import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AnalysisConsent } from '../database/entities/analysis-consent.entity';

export const PRIVATE_ANALYSIS_POLICY_VERSION = 'private-analysis-v1';

export interface PrivateAnalysisConsentDto {
  enabled: boolean;
  acceptedAt: Date | null;
  policyVersion: string;
}

@Injectable()
export class ConsentService {
  constructor(
    @InjectRepository(AnalysisConsent)
    private readonly consentRepo: Repository<AnalysisConsent>,
  ) {}

  async get(userId: string): Promise<PrivateAnalysisConsentDto> {
    const consent = await this.consentRepo.findOne({ where: { userId } });
    return this.toDto(consent);
  }

  async grant(userId: string): Promise<PrivateAnalysisConsentDto> {
    let consent = await this.consentRepo.findOne({ where: { userId } });
    if (!consent) {
      consent = this.consentRepo.create({ userId });
    }
    consent.privateAnalysisEnabled = true;
    consent.acceptedAt ??= new Date();
    consent.policyVersion = PRIVATE_ANALYSIS_POLICY_VERSION;
    return this.toDto(await this.consentRepo.save(consent));
  }

  async revoke(userId: string): Promise<PrivateAnalysisConsentDto> {
    const consent = await this.consentRepo.findOne({ where: { userId } });
    if (!consent) return this.toDto(null);

    consent.privateAnalysisEnabled = false;
    consent.acceptedAt = null;
    return this.toDto(await this.consentRepo.save(consent));
  }

  private toDto(
    consent: AnalysisConsent | null,
  ): PrivateAnalysisConsentDto {
    return {
      enabled: consent?.privateAnalysisEnabled ?? false,
      acceptedAt: consent?.acceptedAt ?? null,
      policyVersion: consent?.policyVersion ?? PRIVATE_ANALYSIS_POLICY_VERSION,
    };
  }
}
