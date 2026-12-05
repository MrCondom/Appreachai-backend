import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
} from '@nestjs/common';

import { PaymentsService } from './payments.service';
import { VerifyGooglePurchaseDto } from './dto/initialize-payment.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('payments')
@UseGuards(JwtAuthGuard)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  // GET /payments/wallet
  @Get('wallet')
  getWallet(@CurrentUser() user: { sub: string }) {
    return this.paymentsService.getWallet(user.sub);
  }

  // GET /payments/transactions
  @Get('transactions')
  getTransactions(@CurrentUser() user: { sub: string }) {
    return this.paymentsService.getTransactions(user.sub);
  }

  // POST /payments/verify
  @Post('verify')
  verifyGooglePurchase(
    @CurrentUser() user: { sub: string },
    @Body() dto: VerifyGooglePurchaseDto,
  ) {
    return this.paymentsService.verifyGooglePurchase(user.sub, dto);
  }
}