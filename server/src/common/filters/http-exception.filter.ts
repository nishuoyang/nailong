import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common'
import type { Request } from 'express'

/**
 * 全局异常过滤器。
 *
 * 除了统一响应格式，这里还负责把「框架/ORM 抛出的、信息量为零的异常」
 * 翻译成有意义的状态码与可读消息，并把 5xx 记录下来 ——
 * 之前这个过滤器不写任何日志，Prisma 的 SQLITE_BUSY / P2025 / P2003
 * 全都会被压成一个无从排查的 500。
 *
 * 【code 字段约定（与 ResponseInterceptor 的成功路径合起来看）】
 * - 成功：`code: 0`（ResponseInterceptor 包装）；
 * - 失败：`code: <HTTP 状态码>`（本过滤器包装，如 400/404/429/500）。
 * 客户端一律按 HTTP 状态码 + message 判定与展示（request.ts 只处理 401 刷新，
 * 各页面读 `err.response?.data?.message`），code 仅作为可读的业务镜像。
 * 历史上「成功 0 / 失败 HTTP 状态」被称为不一致，但统一成一个固定负数或
 * 成功也改成 200 都没有消费者受益，反而丢失状态信息；维持现状并在此注释固化约定。
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter')

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const response = ctx.getResponse()
    const request = ctx.getRequest<Request>()

    /**
     * 客户端在请求中途断开（关标签页、取消上传、网络掉线）。
     *
     * 这类情况下 Node 会抛 `Error: aborted`（栈里是 abortIncoming / socketOnClose），
     * 而它**不是服务端故障** —— 但按默认逻辑会被记成 500 + 完整堆栈，
     * 于是真正的 5xx 被上传中断的噪声淹掉。2026-12-13 发布频道的第一次实测就踩到：
     * 三次从本机中断的音频上传，日志里留下三条 "POST /api/admin/channel/tracks -> 500"。
     *
     * 处理方式：记一条 warn（不带堆栈），按 nginx 的约定回 499（client closed request）。
     * 响应通常已经没人收了，所以只在没发过头的时候写一下。
     */
    const abortedByClient =
      (exception instanceof Error && exception.message === 'aborted') ||
      (request as unknown as { aborted?: boolean })?.aborted === true
    if (abortedByClient) {
      this.logger.warn(
        `${request?.method ?? '-'} ${request?.originalUrl ?? '-'} -> 499 客户端提前断开`,
      )
      if (!response.headersSent) response.status(499).end()
      else response.end()
      return
    }

    let status = HttpStatus.INTERNAL_SERVER_ERROR
    let message = '服务器内部错误'

    if (exception instanceof HttpException) {
      status = exception.getStatus()
      const res = exception.getResponse()
      message = typeof res === 'string' ? res : (res as any).message || exception.message

      if (Array.isArray(message)) {
        // ValidationPipe 的 message 是字符串数组，拼起来即可
        message = message.join('; ')
      }
    } else {
      // 非 HttpException：识别 Prisma 错误码，给出比 500 更准确的语义
      const mapped = this.mapPrismaError(exception)
      if (mapped) {
        status = mapped.status
        message = mapped.message
      }
    }

    // 只有 5xx 记完整堆栈：4xx 是正常的客户端错误（比如验证码错、图片不存在），
    // 记成 error 会把日志淹掉，反而让真正的故障看不见。
    if (status >= 500) {
      this.logger.error(
        `${request?.method ?? '-'} ${request?.originalUrl ?? '-'} -> ${status} ${message}`,
        exception instanceof Error ? exception.stack : String(exception),
      )
    }

    // 注意：响应头可能已经开始发送（例如流式接口中途出错），此时再写会抛 ERR_HTTP_HEADERS_SENT
    if (response.headersSent) {
      response.end()
      return
    }

    response.status(status).json({
      code: status,
      message,
      data: null,
    })
  }

  /** Prisma 已知错误码 → HTTP 语义。未识别的返回 null，仍走 500。 */
  private mapPrismaError(exception: unknown): { status: number; message: string } | null {
    const code = (exception as { code?: unknown })?.code
    if (typeof code !== 'string') return null

    switch (code) {
      // 记录不存在（update/delete 的目标被并发删掉了）
      case 'P2025':
        return { status: HttpStatus.NOT_FOUND, message: '记录不存在或已被删除' }
      // 外键约束失败（例如给不存在的分类关联图片）
      case 'P2003':
        return { status: HttpStatus.CONFLICT, message: '关联数据不存在' }
      // 唯一约束冲突（并发写入同一 email/username）
      case 'P2002':
        return { status: HttpStatus.CONFLICT, message: '数据已存在' }
      // SQLite 写锁超时：WAL 模式下读写不互斥，但仍可能出现写-写竞争，
      // 属于「稍后重试就能成功」的瞬时故障，用 503 + Retry-After 语义表达
      case 'P2034':
        return { status: HttpStatus.SERVICE_UNAVAILABLE, message: '数据库繁忙，请稍后重试' }
      default:
        return null
    }
  }
}
