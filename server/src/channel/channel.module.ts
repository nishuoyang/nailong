import { Module } from '@nestjs/common'
import { ChannelController } from './channel.controller'
import { ChannelAdminController } from './channel-admin.controller'
import { ChannelService } from './channel.service'
import { ChannelTrackService } from './channel-track.service'
import { ChannelSchedulerService } from './channel-scheduler.service'

/**
 * 罗德岛动态频道：公开读 + 点赞 + 后台审核 + 曲目 + 云端定时任务。
 *
 * PrismaModule / RedisModule / MinioModule 都是 @Global，这里不需要重复 import。
 */
@Module({
  controllers: [ChannelController, ChannelAdminController],
  providers: [ChannelService, ChannelTrackService, ChannelSchedulerService],
  exports: [ChannelService, ChannelTrackService, ChannelSchedulerService],
})
export class ChannelModule {}
