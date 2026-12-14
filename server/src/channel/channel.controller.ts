import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { Public } from '../common/decorators/public.decorator'
import { CurrentUser } from '../common/decorators/current-user.decorator'
import { ChannelService } from './channel.service'

type Viewer = { id: string; role?: string } | undefined

/**
 * 罗德岛动态频道的公开读接口 + 两个需要登录的写接口。
 *
 * 公开端点用 @Public()：JwtAuthGuard 会**手动解析** token（有则设 request.user，无则放行），
 * 所以「游客也能看到点赞数，登录用户还能看到自己有没有点过」用一个接口就能覆盖，
 * 不需要拆成两条路由。
 */
@Controller('channel')
export class ChannelController {
  constructor(private channel: ChannelService) {}

  @Public()
  @Get('posts')
  async posts(
    @Query('size') size?: string,
    @Query('before') before?: string,
    @Query('personaId') personaId?: string,
    @Query('q') q?: string,
    @Query('type') type?: string,
    @CurrentUser() user?: Viewer,
  ) {
    return this.channel.listPosts(
      { size: size ? Number(size) : undefined, before, personaId, q, type },
      user?.id,
    )
  }

  @Public()
  @Get('posts/:id')
  async post(@Param('id') id: string, @CurrentUser() user?: Viewer) {
    return this.channel.findOne(id, user?.id, user?.role === 'admin')
  }

  @Public()
  @Get('personas')
  async personas() {
    return this.channel.listPersonas()
  }

  @Public()
  @Get('tracks')
  async tracks() {
    return this.channel.listTracks()
  }

  @Public()
  @Get('credits')
  async credits() {
    return this.channel.credits()
  }

  @Public()
  @Get('status')
  async status(@CurrentUser() user?: Viewer) {
    return this.channel.getStatus(user?.id)
  }

  /** 进入频道：把已读水位推到当前时刻（小红点消失） */
  @UseGuards(JwtAuthGuard)
  @Post('seen')
  async seen(@CurrentUser() user: { id: string }) {
    return this.channel.markSeen(user.id)
  }

  /** 点赞 toggle：只有点赞，没有评论/收藏 */
  @UseGuards(JwtAuthGuard)
  @Post('posts/:id/like')
  async like(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.channel.toggleLike(user.id, id)
  }
}
