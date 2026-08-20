import { Injectable } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'node:crypto';

@Injectable()
export class OAuthStateService {
  create(): string {
    return randomBytes(32).toString('base64url');
  }

  verify(expected: string | undefined, received: string | undefined): boolean {
    if (!expected || !received) return false;

    const expectedBuffer = Buffer.from(expected, 'utf8');
    const receivedBuffer = Buffer.from(received, 'utf8');
    if (expectedBuffer.length !== receivedBuffer.length) return false;

    return timingSafeEqual(expectedBuffer, receivedBuffer);
  }
}
