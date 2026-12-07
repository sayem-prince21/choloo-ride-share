import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '../../config/env.js'
import { GooglePlacesProvider } from './google-places.provider.js'
import { LocalPlacesProvider } from './local-places.provider.js'
import { PLACES_PROVIDER } from './places-provider.js'
import { PlacesController } from './places.controller.js'
import { PlacesService } from './places.service.js'

@Module({
  controllers: [PlacesController],
  providers: [
    PlacesService,
    {
      provide: PLACES_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const apiKey = config.get('GOOGLE_MAPS_API_KEY', { infer: true })
        return apiKey ? new GooglePlacesProvider(apiKey) : new LocalPlacesProvider()
      },
    },
  ],
})
export class PlacesModule {}
