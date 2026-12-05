import {
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';

interface AuthenticatedRequest {
  user?: {
    sub: string;
    email: string;
    role: string;
  };
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const request =
      context.switchToHttp().getRequest<AuthenticatedRequest>();

    return request.user;
  },
);