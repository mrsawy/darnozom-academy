import { forwardRef, Module } from '@nestjs/common';
import { AuthModule } from 'src/auth/auth.module';
import { RoleModule } from 'src/role/role.module';
import { OrganizationService } from './organization.service';
import { OrganizationController } from './organization.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { Organization, OrganizationSchema } from './entities/organization.entity';
import { OrganizationControllerMessage } from './organization.controller.message';
import { SubscriptionModule } from 'src/subscription/subscription.module';
import { OrganizationStatsListener } from './events/organization-stats.listener';
import { Page, PageSchema } from 'src/page/entities/page.entity';
import { CustomDomainService } from './services/custom-domain.service';
import { InternalDomainsController } from './controllers/internal-domains.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Organization.name, schema: OrganizationSchema },
      { name: Page.name, schema: PageSchema },
    ]),
    SubscriptionModule,
    // Needed by RequirePermissionsGuard (AuthGuard -> AuthService) on the settings handlers.
    // AuthModule already imports OrganizationModule, hence forwardRef.
    forwardRef(() => AuthModule),
    // Provides CaslAbilityFactory, the guard's second dependency.
    RoleModule,
  ],
  controllers: [OrganizationController, InternalDomainsController, OrganizationControllerMessage],
  providers: [OrganizationService, CustomDomainService, OrganizationStatsListener],
  exports: [MongooseModule, OrganizationService, CustomDomainService],
})
export class OrganizationModule {}
