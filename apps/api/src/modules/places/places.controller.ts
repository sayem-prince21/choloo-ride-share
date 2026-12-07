import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common'
import { PlaceSearchQuerySchema, SavedPlaceInputSchema } from '@choloo/types'
import type { Place, PlaceSearchQuery, SavedPlace, SavedPlaceInput } from '@choloo/types'
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js'
import { Auth, CurrentUser } from '../auth/auth.decorators.js'
import type { AuthUser } from '../auth/auth.types.js'
import { PlacesService } from './places.service.js'

@Controller('places')
@Auth('rider')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  @Get('search')
  search(
    @Query(new ZodValidationPipe(PlaceSearchQuerySchema)) query: PlaceSearchQuery,
  ): Promise<Place[]> {
    return this.places.search(query)
  }

  @Get('saved')
  listSaved(@CurrentUser() user: AuthUser): Promise<SavedPlace[]> {
    return this.places.listSaved(user.id)
  }

  @Post('saved')
  save(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(SavedPlaceInputSchema)) input: SavedPlaceInput,
  ): Promise<SavedPlace> {
    return this.places.save(user.id, input)
  }

  @Delete('saved/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.places.remove(user.id, id)
  }
}
