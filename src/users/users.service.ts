import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        picture: true,
        role: true,
        status: true,
        interfaceLanguage: true,
        createdAt: true,
        updatedAt: true,
        creditWallet: {
          select: {
            aiCredits: true,
            advertisingCredits: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User account not found.');
    }

    return user;
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('User account not found.');
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.interfaceLanguage !== undefined && {
          interfaceLanguage: dto.interfaceLanguage,
        }),
      },
      select: {
        id: true,
        email: true,
        name: true,
        picture: true,
        role: true,
        status: true,
        interfaceLanguage: true,
        updatedAt: true,
      },
    });
  }

  async getMyApps(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('User account not found.');
    }

    const userApps = await this.prisma.userApp.findMany({
      where: { userId },
      include: {
        app: {
          select: {
            id: true,
            packageName: true,
            playStoreUrl: true,
            title: true,
            developer: true,
            iconUrl: true,
            description: true,
            category: true,
            rating: true,
            ratingsCount: true,
            downloads: true,
            contentRating: true,
            listingLanguage: true,
            storeCountry: true,
            lastFetchedAt: true,
          },
        },
      },
      orderBy: {
        addedAt: 'desc',
      },
    });

    return userApps.map((item) => ({
      id: item.id,
      addedAt: item.addedAt,
      app: item.app,
    }));
  }

  async deactivateAccount(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User account not found.');
    }

    if (user.role === 'ADMIN') {
      throw new ForbiddenException(
        'Administrator accounts cannot be deactivated through this endpoint.',
      );
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'This account is already inactive.',
      );
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { status: 'INACTIVE' },
    });

    return {
      message: 'Your account has been deactivated successfully.',
    };
  }
}