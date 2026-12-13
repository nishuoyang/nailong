import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { Roles } from '../common/decorators/roles.decorator'
import { CurrentUser } from '../common/decorators/current-user.decorator'
import { ChannelService } from './channel.service'
import { ChannelTrackService, TRACK_MAX_BYTES } from './channel-track.service'
import { ChannelSchedulerService } from './channel-scheduler.service'
import { PrismaService } from '../prisma/prisma.service'

/**
 * 频道后台。
 *
 * 挂 `@Roles('admin')`：全局 JwtAuthGuard 保证必须登录，RolesGuard 保证必须是管理员。
 * 这里**不**用 @Public()——后台任何一个口子都不能免登录。
 *
 * 官方号是系统账号，它的 id 通过 `official` 接口取，前端不用硬编码 uuid。
 */
@Controller('admin/channel')
@Roles('admin')
export class ChannelAdminController {
  constructor(
    private channel: ChannelService,
    private tracks: ChannelTrackService,
    private scheduler: ChannelSchedulerService,
    private prisma: PrismaService,
  ) {}

  /** 发帖时用的「我是谁」——官方号 id 由后端给出 */
  @Get('official')
  async official() {
    const user = await this.prisma.user.findFirst({
      where: { role: 'official' },
      select: { id: true, username: true },
    })
    if (!user) throw new BadRequestException('官方账号不存在，请先执行频道种子脚本')
    return user
  }

  // ───────────────────────── 动态 ─────────────────────────

  @Get('posts')
  async posts(
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('size') size?: string,
    @Query('q') q?: string,
  ) {
    return this.channel.listAdminPosts({
      status,
      page: page ? Number(page) : undefined,
      size: size ? Number(size) : undefined,
      q,
    })
  }

  @Post('posts')
  async createPost(
    @Body()
    body: {
      content?: string
      personaId?: string | null
      images?: unknown
      trackId?: string | null
      scheduledAt?: string | null
      publish?: 'now' | 'schedule' | null
    },
    @CurrentUser() user: { id: string; role?: string },
  ) {
    const official = await this.prisma.user.findFirst({
      where: { role: 'official' },
      select: { id: true },
    })
    // 管理员代发时统一挂在官方号名下：persona 只决定「以谁的身份」，
    // 权限与归属仍然是同一个系统账号（方案 §5 的口径）。
    const authorId = user.role === 'official' ? user.id : (official?.id ?? user.id)
    return this.channel.createPost({
      authorId,
      content: body.content,
      personaId: body.personaId,
      images: body.images,
      trackId: body.trackId,
      scheduledAt: body.scheduledAt,
      publish: body.publish ?? null,
      source: 'admin',
    })
  }

  @Patch('posts/:id')
  async updatePost(
    @Param('id') id: string,
    @Body()
    body: {
      content?: string
      personaId?: string | null
      images?: unknown
      trackId?: string | null
      scheduledAt?: string | null
      status?: string
    },
  ) {
    return this.channel.updatePost(id, body)
  }

  /** 审核：approve（可带未来的 scheduledAt）/ reject */
  @Post('posts/:id/review')
  async review(
    @Param('id') id: string,
    @Body() body: { action?: string; scheduledAt?: string | null },
  ) {
    return this.channel.reviewPost(id, body.action ?? '', body.scheduledAt)
  }

  @Delete('posts/:id')
  async removePost(@Param('id') id: string) {
    return this.channel.deletePost(id)
  }

  // ───────────────────────── 角色 ─────────────────────────

  @Get('personas')
  async personas() {
    return this.prisma.channelPersona.findMany({
      orderBy: [{ sortOrder: 'asc' }, { codename: 'asc' }],
    })
  }

  @Patch('personas/:id')
  async updatePersona(
    @Param('id') id: string,
    @Body()
    body: {
      title?: string
      isActive?: boolean
      sortOrder?: number
      promptSeed?: string
      traits?: string
    },
  ) {
    const data: Record<string, unknown> = {}
    if (body.title !== undefined) data.title = body.title
    if (body.isActive !== undefined) data.isActive = !!body.isActive
    if (body.sortOrder !== undefined) data.sortOrder = Number(body.sortOrder)
    if (body.promptSeed !== undefined) data.promptSeed = String(body.promptSeed)
    if (body.traits !== undefined) data.traits = String(body.traits)
    if (Object.keys(data).length === 0) throw new BadRequestException('没有要修改的字段')
    const row = await this.prisma.channelPersona.update({ where: { id }, data })
    return { id: row.id, codename: row.codename, isActive: row.isActive }
  }

  // ───────────────────────── 曲目 ─────────────────────────

  @Get('tracks')
  async listTracks(@Query('status') status?: string) {
    return this.tracks.list(status)
  }

  @Post('tracks')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: TRACK_MAX_BYTES } }))
  async uploadTrack(
    @UploadedFile() file: Express.Multer.File,
    @Body()
    body: {
      title?: string
      artist?: string
      album?: string
      sourceName?: string
      sourceUrl?: string
      coverUrl?: string
      duration?: string
    },
    @CurrentUser() user: { id: string },
  ) {
    return this.tracks.upload(file, user.id, body ?? {})
  }

  @Post('tracks/:id/review')
  async reviewTrack(@Param('id') id: string, @Body() body: { action?: string }) {
    return this.tracks.review(id, body.action ?? '')
  }

  @Patch('tracks/:id')
  async patchTrack(@Param('id') id: string, @Body() body: { duration?: string }) {
    return this.tracks.setDuration(id, body.duration)
  }

  @Delete('tracks/:id')
  async removeTrack(@Param('id') id: string) {
    return this.tracks.remove(id)
  }

  // ───────────────────────── 定时任务 ─────────────────────────

  /** 上次/下次生成时间、上次结果、当前配置 —— 后台面板直接用 */
  @Get('scheduler')
  async schedulerState() {
    return this.scheduler.getState()
  }

  @Patch('scheduler')
  async updateScheduler(@Body() body: { enabled?: boolean; intervalMinutes?: number }) {
    return this.scheduler.updateSettings(body ?? {})
  }

  /** 手动触发一次生成（会走同一把 Redis 锁，和定时器互斥） */
  @Post('scheduler/generate')
  async generateNow() {
    return this.scheduler.runGeneration('manual')
  }
}
