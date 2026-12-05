import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { PaginateModel, PaginateOptions, Types } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { PageAssetKind, PageErrors } from '@darnozom/shared-types';
import { FileService } from 'src/file/file.service';
import { PageAsset, PageAssetDocument } from '../entities/page-asset.entity';
import { RegisterPageAssetDto, RequestPageAssetUploadUrlDto } from '../dto/page-asset.dto';

function inferAssetKind(mimeType: string, fileName: string): PageAssetKind {
  const mime = mimeType.toLowerCase();
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (mime.startsWith('image/')) return PageAssetKind.IMAGE;
  if (mime.startsWith('video/')) return PageAssetKind.VIDEO;
  if (mime === 'text/html' || ext === 'html' || ext === 'htm') return PageAssetKind.HTML;
  if (mime === 'text/css' || ext === 'css') return PageAssetKind.STYLESHEET;
  if (mime === 'application/zip' || ext === 'zip') return PageAssetKind.ARCHIVE;
  if (
    mime === 'application/pdf' ||
    mime.includes('word') ||
    mime.includes('presentation') ||
    mime.includes('spreadsheet') ||
    mime === 'text/plain'
  ) {
    return PageAssetKind.DOCUMENT;
  }
  return PageAssetKind.OTHER;
}

@Injectable()
export class PageAssetService {
  constructor(
    @InjectModel(PageAsset.name) private readonly pageAssetModel: PaginateModel<PageAssetDocument>,
    private readonly fileService: FileService,
    private readonly configService: ConfigService
  ) {}

  buildPublicUrl(s3Key: string): string {
    const cleanKey = s3Key.replace(/^\/+/, '');
    const cfDomain = this.configService.get<string>('CLOUDFRONT_DOMAIN')?.trim();
    if (cfDomain) {
      return `https://${cfDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '')}/${cleanKey}`;
    }
    const bucket = this.configService.get<string>('S3_BUCKET_NAME') ?? '';
    const region = this.configService.get<string>('AWS_REGION') ?? 'eu-central-1';
    return `https://${bucket}.s3.${region}.amazonaws.com/${cleanKey}`;
  }

  async generateUploadUrl(
    organizationId: string,
    username: string,
    dto: RequestPageAssetUploadUrlDto
  ) {
    const rawExt = dto.fileName.includes('.') ? dto.fileName.split('.').pop() ?? 'bin' : 'bin';
    const safeExt = rawExt.toLowerCase().replaceAll(/[^a-z0-9]/g, '') || 'bin';
    const s3Key = `public/pages/assets/${organizationId}/${uuidv4()}.${safeExt}`;

    const presigned = await this.fileService.generatePresignedUrl({
      fileType: dto.mimeType,
      fileSize: dto.sizeBytes,
      fileKey: s3Key,
      userUserName: username,
      isPublic: true,
    });

    return {
      uploadUrl: presigned.uploadUrl,
      s3Key: presigned.fileKey,
      publicUrl: this.buildPublicUrl(presigned.fileKey),
      kind: inferAssetKind(dto.mimeType, dto.fileName),
      expiresAt: presigned.expiresAt,
    };
  }

  async registerAsset(
    organizationId: string,
    userId: string,
    dto: RegisterPageAssetDto
  ) {
    const expectedPrefix = `public/pages/assets/${organizationId}/`;
    if (!dto.s3Key.startsWith(expectedPrefix)) {
      throw new BadRequestException('Asset key does not belong to this organization');
    }

    const kind = dto.kind ?? inferAssetKind(dto.mimeType, dto.fileName);
    const publicUrl = this.buildPublicUrl(dto.s3Key);

    return this.pageAssetModel.create({
      organizationId: new Types.ObjectId(organizationId),
      uploadedBy: new Types.ObjectId(userId),
      fileName: dto.fileName,
      mimeType: dto.mimeType,
      sizeBytes: dto.sizeBytes,
      s3Key: dto.s3Key,
      publicUrl,
      kind,
      tags: dto.tags ?? [],
    });
  }

  async listAssets(
    organizationId: string,
    kind?: PageAssetKind,
    options?: PaginateOptions
  ) {
    const filter: Record<string, unknown> = {
      organizationId: new Types.ObjectId(organizationId),
    };
    if (kind) {
      filter.kind = kind;
    }
    return this.pageAssetModel.paginate(filter, {
      limit: 50,
      ...options,
      sort: { createdAt: -1 },
    });
  }

  async deleteAsset(organizationId: string, assetId: string) {
    const asset = await this.pageAssetModel
      .findOne({
        _id: new Types.ObjectId(assetId),
        organizationId: new Types.ObjectId(organizationId),
      })
      .exec();

    if (!asset) {
      throw new NotFoundException(PageErrors.PAGE_ASSET_NOT_FOUND);
    }

    if (asset.s3Key) {
      await this.fileService.deleteFile(asset.s3Key);
    }

    await this.pageAssetModel.findByIdAndDelete(asset._id).exec();
    return { success: true, deletedId: assetId };
  }
}
