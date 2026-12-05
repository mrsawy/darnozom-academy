import { Module } from '@nestjs/common';
import { PageService } from './page.service';
import { PageControllerMessage } from './page.controller.message';
import { Page, PageSchema } from './entities/page.entity';
import { PageAsset, PageAssetSchema } from './entities/page-asset.entity';
import { CustomComponent, CustomComponentSchema } from './entities/custom-component.entity';
import { PageAssetService } from './services/page-asset.service';
import { CustomComponentService } from './services/custom-component.service';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from 'src/auth/auth.module';
import { RoleModule } from 'src/role/role.module';
import { SubscriptionModule } from 'src/subscription/subscription.module';
import { FileModule } from 'src/file/file.module';
import { Organization, OrganizationSchema } from 'src/organization/entities/organization.entity';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Page.name, schema: PageSchema },
      { name: PageAsset.name, schema: PageAssetSchema },
      { name: CustomComponent.name, schema: CustomComponentSchema },
      { name: Organization.name, schema: OrganizationSchema },
    ]),
    AuthModule,
    RoleModule,
    SubscriptionModule,
    FileModule,
  ],
  controllers: [PageControllerMessage],
  providers: [PageService, PageAssetService, CustomComponentService],
  exports: [PageService, PageAssetService, CustomComponentService],
})
export class PageModule {}
