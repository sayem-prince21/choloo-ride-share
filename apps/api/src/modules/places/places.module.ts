import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '../../config/env.js'
import { BarikoiPlacesProvider } from './barikoi-places.provider.js'
import { GooglePlacesProvider } from './google-places.provider.js'
import { LocalPlacesProvider } from './local-places.provider.js'
import { PLACES_PROVIDERS } from './places-provider.js'
import type { PlacesProvider } from './places-provider.js'
import { PlacesController } from './places.controller.js'
import { PlacesService } from './places.service.js'

@Module({
  controllers: [PlacesController],
  providers: [
    PlacesService,
    {
      // Tried in this order; one without a key is left out. The built-in list is always last.
      provide: PLACES_PROVIDERS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): PlacesProvider[] => {
        const google = config.get('GOOGLE_MAPS_API_KEY', { infer: true })
        const barikoi = config.get('BARIKOI_API_KEY', { infer: true })
        return [
          ...(google
            ? [new GooglePlacesProvider(google, config.get('GOOGLE_PLACES_URL', { infer: true }))]
            : []),
          ...(barikoi
            ? [new BarikoiPlacesProvider(barikoi, config.get('BARIKOI_BASE_URL', { infer: true }))]
            : []),
          new LocalPlacesProvider(),
        ]
      },
    },
  ],
})
export class PlacesModule {}
