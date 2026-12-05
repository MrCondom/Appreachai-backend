import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuthService {
  private googleClient: OAuth2Client;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    this.googleClient = new OAuth2Client(
      this.configService.getOrThrow<string>('GOOGLE_CLIENT_ID'),
    );
  }

  async googleLogin(idToken: string) {
    const clientId =
      this.configService.getOrThrow<string>('GOOGLE_CLIENT_ID');

    let payload;

    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken,
        audience: clientId,
      });

      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Invalid Google ID token.');
    }

    if (
      !payload ||
      !payload.sub ||
      !payload.email ||
      payload.email_verified !== true
    ) {
      throw new UnauthorizedException(
        'Google account verification failed.',
      );
    }

    const googleId = payload.sub;
    const email = payload.email.toLowerCase();

    const existingEmail = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingEmail && existingEmail.googleId !== googleId) {
      throw new ConflictException(
        'This email is already associated with another account.',
      );
    }

    const user = await this.prisma.$transaction(async (tx) => {
      const account = await tx.user.upsert({
        where: { googleId },
        create: {
          googleId,
          email,
          name: payload.name ?? null,
          picture: payload.picture ?? null,
          role: 'USER',
          status: 'ACTIVE',
          interfaceLanguage: 'en',
        },
        update: {
          email,
          name: payload.name ?? null,
          picture: payload.picture ?? null,
        },
      });

      await tx.creditWallet.upsert({
        where: { userId: account.id },
        create: {
          userId: account.id,
          aiCredits: 0,
          advertisingCredits: 0,
        },
        update: {},
      });

      return account;
    });

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'Your AppReach AI account is not active.',
      );
    }

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      message: 'Google authentication successful.',
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        picture: user.picture,
        role: user.role,
        interfaceLanguage: user.interfaceLanguage,
      },
    };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        email: true,
        name: true,
        picture: true,
        role: true,
        status: true,
        interfaceLanguage: true,
        createdAt: true,
        creditWallet: {
          select: {
            aiCredits: true,
            advertisingCredits: true,
          },
        },
      },
    });
  
    if (!user) {
      throw new UnauthorizedException('User account not found.');
    }
  
    return user;
  }
}