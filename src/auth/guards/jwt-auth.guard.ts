import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';

interface AuthenticatedRequest {
  headers: {
    authorization?: string;
  };
  user?: {
    id: string;
    sub: string;
    email: string;
    role: string;
  };
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request =
      context.switchToHttp().getRequest<AuthenticatedRequest>();

    const authorization = request.headers.authorization;

    if (!authorization || !authorization.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Authentication token is required.',
      );
    }

    const token = authorization.substring(7);

    let payload: { sub: string };

    try {
      payload = await this.jwtService.verifyAsync(token);

      if (!payload.sub) {
        throw new UnauthorizedException();
      }
    } catch {
      throw new UnauthorizedException(
        'Invalid or expired authentication token.',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: {
        id: payload.sub,
      },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User account not found.');
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'Your AppReach AI account is not active.',
      );
    }

    request.user = {
      id: user.id,
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    return true;
  }
}