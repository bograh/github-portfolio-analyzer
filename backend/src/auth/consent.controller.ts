import { Controller, Delete, Get, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import { ConsentService, type PrivateAnalysisConsentDto } from './consent.service';
import type { AuthenticatedRequest } from './types';

@Controller('auth/consent/private-analysis')
@UseGuards(AuthGuard)
export class ConsentController {
  constructor(private readonly consentService: ConsentService) {}

  @Get()
  get(@Req() req: AuthenticatedRequest): Promise<PrivateAnalysisConsentDto> {
    return this.consentService.get(req.user.sub);
  }

  @Put()
  grant(@Req() req: AuthenticatedRequest): Promise<PrivateAnalysisConsentDto> {
    return this.consentService.grant(req.user.sub);
  }

  @Delete()
  revoke(
    @Req() req: AuthenticatedRequest,
  ): Promise<PrivateAnalysisConsentDto> {
    return this.consentService.revoke(req.user.sub);
  }
}
