import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { MinioService, type ObjectMeta } from '../minio/minio.service'
import { cleanText } from '../common/utils/text'

/** 单曲上限 20MB（128kbps 约 21 分钟，足够放一整首 OST） */
export const TRACK_MAX_BYTES = 20 * 1024 * 1024
/** 时长上限 15 分钟：挡住「把一整张专辑拼成一个文件」这类用法 */
export const TRACK_MAX_SECONDS = 15 * 60

/**
 * 支持的音频格式。
 *
 * 判定只看**文件头**，不看客户端声明的 Content-Type 或扩展名 ——
 * 这两者都是客户端可控的，而 `<audio>` 实际上只认真实编码。
 */
const AUDIO_FORMATS = ['mp3', 'm4a', 'ogg', 'wav'] as const
type AudioFormat = (typeof AUDIO_FORMATS)[number]

const MIME_BY_FORMAT: Record<AudioFormat, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
}

/**
 * 按 magic bytes 判断音频格式。
 *
 * - MP3：`ID3` 标签开头，或直接是帧同步 `0xFF 0xEx/0xFx`
 * - M4A/MP4：偏移 4 处是 `ftyp`
 * - OGG：`OggS`
 * - WAV：`RIFF....WAVE`
 */
export function sniffAudioFormat(buffer: Buffer): AudioFormat | null {
  if (buffer.length < 12) return null
  const ascii = (start: number, end: number) => buffer.subarray(start, end).toString('latin1')
  if (ascii(0, 3) === 'ID3') return 'mp3'
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return 'mp3'
  if (ascii(4, 8) === 'ftyp') return 'm4a'
  if (ascii(0, 4) === 'OggS') return 'ogg'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'wav'
  return null
}

/** MPEG Audio Layer III 的码率表（kbps），按版本 + 层 + 索引 */
const MP3_BITRATES: Record<string, number[]> = {
  '1-3': [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  '2-3': [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
}

/**
 * 估算时长（秒）。
 *
 * 为什么是「估算」而不是「解析」：真正的时长要从 Xing/Info 头或逐帧解析得来，
 * 那是几百行代码 + 一个音频库的事，而这里只需要一个**上界**来判断「是不是超长」。
 * 所以 mp3 取首帧码率按 CBR 折算（VBR 会略低估，但配合 20MB 体积上限足够拦住滥用），
 * wav 按未压缩字节率精确算；m4a/ogg 拿不到，返回 null（由体积上限兜底，前端播放时补真实时长）。
 */
export function estimateDuration(buffer: Buffer, format: AudioFormat): number | null {
  if (format === 'wav') {
    const byteRate = buffer.readUInt32LE(28)
    const dataSize = buffer.length - 44
    if (byteRate > 0) return Math.round(dataSize / byteRate)
    return null
  }

  if (format === 'mp3') {
    // 跳过 ID3v2 头（10 字节 + 同步安全整数表示的长度）
    let offset = 0
    if (buffer.subarray(0, 3).toString('latin1') === 'ID3') {
      const size =
        ((buffer[6] & 0x7f) << 21) | ((buffer[7] & 0x7f) << 14) | ((buffer[8] & 0x7f) << 7) | (buffer[9] & 0x7f)
      offset = 10 + size
    }
    // 找到第一个帧同步（最多找 64KB，防止在脏数据里空转）
    const limit = Math.min(buffer.length - 4, offset + 64 * 1024)
    for (let i = offset; i < limit; i++) {
      if (buffer[i] !== 0xff || (buffer[i + 1] & 0xe0) !== 0xe0) continue
      const versionBits = (buffer[i + 1] >> 3) & 0x03 // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
      const layerBits = (buffer[i + 1] >> 1) & 0x03 // 1 = Layer III
      if (layerBits !== 1) continue
      const bitrateIndex = (buffer[i + 2] >> 4) & 0x0f
      const table = MP3_BITRATES[versionBits === 3 ? '1-3' : '2-3']
      const kbps = table?.[bitrateIndex] ?? 0
      if (!kbps) continue
      return Math.round((buffer.length * 8) / (kbps * 1000))
    }
  }

  return null
}

@Injectable()
export class ChannelTrackService {
  constructor(
    private prisma: PrismaService,
    private minio: MinioService,
  ) {}

  /** 后台列表：默认全部状态（审核要用），可筛 */
  async list(status?: string) {
    const rows = await this.prisma.channelTrack.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      include: { posts: { select: { postId: true } } },
    })
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      artist: row.artist,
      album: row.album,
      audioUrl: row.audioUrl,
      coverUrl: row.coverUrl,
      sourceName: row.sourceName,
      sourceUrl: row.sourceUrl,
      duration: row.duration,
      status: row.status,
      uploadedBy: row.uploadedBy,
      createdAt: row.createdAt,
      postCount: row.posts.length,
    }))
  }

  /**
   * 上传音频。
   *
   * 入库默认 pending：曲目一旦公开就等于对外提供试听，必须人工确认来源与授权，
   * 与「AI 生成只写 pending」是同一条原则。
   */
  async upload(
    file: Express.Multer.File,
    userId: string,
    meta: {
      title?: string
      artist?: string
      album?: string
      sourceName?: string
      sourceUrl?: string
      coverUrl?: string
      duration?: string | number
    },
  ) {
    if (!file) throw new BadRequestException('请选择音频文件')
    if (file.size > TRACK_MAX_BYTES) {
      throw new BadRequestException(`音频不能超过 ${TRACK_MAX_BYTES / 1024 / 1024}MB`)
    }

    const format = sniffAudioFormat(file.buffer)
    if (!format) throw new BadRequestException('仅支持 MP3 / M4A / OGG / WAV')

    const estimated = estimateDuration(file.buffer, format)
    if (estimated && estimated > TRACK_MAX_SECONDS) {
      throw new BadRequestException(`音频时长不能超过 ${TRACK_MAX_SECONDS / 60} 分钟`)
    }

    const title = cleanText(meta.title, 80)
    if (!title) throw new BadRequestException('请填写曲名')

    const objectName = `channel-audio/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${format}`
    const putMeta: ObjectMeta = {
      'Content-Type': MIME_BY_FORMAT[format],
      // 对象名带随机串、内容永不覆盖；但音频允许后续替换来源标注，所以不给 immutable 的极端时长
      'Cache-Control': 'public, max-age=604800',
    }
    await this.minio.putObject(objectName, file.buffer, putMeta)

    const created = await this.prisma.channelTrack.create({
      data: {
        title,
        artist: meta.artist ? cleanText(meta.artist, 60) || null : null,
        album: meta.album ? cleanText(meta.album, 60) || null : null,
        audioUrl: `${this.minio.baseUrl}/${objectName}`,
        coverUrl: meta.coverUrl && /^https?:\/\//i.test(meta.coverUrl) ? meta.coverUrl : null,
        sourceName: meta.sourceName ? cleanText(meta.sourceName, 60) || null : null,
        sourceUrl: meta.sourceUrl && /^https?:\/\//i.test(meta.sourceUrl) ? meta.sourceUrl : null,
        duration: estimated ?? (Number(meta.duration) || null),
        status: 'pending',
        uploadedBy: userId,
      },
    })

    return {
      id: created.id,
      title: created.title,
      status: created.status,
      duration: created.duration,
      audioUrl: created.audioUrl,
    }
  }

  /** 审核：approved 才会出现在公开列表，也才能被动态引用 */
  async review(id: string, action: string) {
    const track = await this.prisma.channelTrack.findUnique({ where: { id } })
    if (!track) throw new NotFoundException('曲目不存在')
    if (action !== 'approve' && action !== 'reject') {
      throw new BadRequestException('action 只能是 approve / reject')
    }
    const updated = await this.prisma.channelTrack.update({
      where: { id },
      data: { status: action === 'approve' ? 'approved' : 'rejected' },
    })
    return { id: updated.id, status: updated.status }
  }

  /** 补写时长（前端首次播放时探测到的真实值回填，比在线估算准） */
  async setDuration(id: string, duration: unknown) {
    const seconds = Math.round(Number(duration))
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > TRACK_MAX_SECONDS) {
      throw new BadRequestException('时长不合法')
    }
    await this.prisma.channelTrack.update({ where: { id }, data: { duration: seconds } })
    return { id, duration: seconds }
  }

  async remove(id: string) {
    const track = await this.prisma.channelTrack.findUnique({
      where: { id },
      include: { posts: { select: { postId: true } } },
    })
    if (!track) throw new NotFoundException('曲目不存在')
    if (track.posts.length > 0) {
      throw new BadRequestException('该曲目已挂在动态上，请先解除关联再删除')
    }

    // 先删对象再删行：反过来的话，删行成功、删对象失败就永远找不到这个孤儿文件了
    const objectName = track.audioUrl.split('/').slice(-2).join('/')
    if (objectName.startsWith('channel-audio/')) {
      try {
        await this.minio.removeObject(objectName)
      } catch {
        // 对象删除失败不阻塞数据库删除（与 deleteImage 的策略一致）
      }
    }
    await this.prisma.channelTrack.delete({ where: { id } })
    return { id, deleted: true }
  }
}
