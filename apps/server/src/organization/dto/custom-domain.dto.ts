import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class SetCustomDomainDto {
  @IsString()
  @MinLength(3)
  @MaxLength(253)
  hostname: string;
}

export class CustomDomainHostnameDto {
  @IsString()
  @MinLength(3)
  @MaxLength(253)
  hostname: string;
}

export class SetCustomDomainHomePageDto {
  @IsString()
  @MinLength(3)
  @MaxLength(253)
  hostname: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  homePageSlug: string | null;
}

export class ResolveCustomDomainDto {
  @IsString()
  @MinLength(1)
  @MaxLength(253)
  hostname: string;
}

export class UpdateSeoFilesDto {
  @IsOptional()
  @IsString()
  @MaxLength(200_000)
  robotsTxt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200_000)
  sitemapXml?: string;
}

export class GetSeoFileDto {
  @IsString()
  @MinLength(3)
  @MaxLength(253)
  hostname: string;

  @IsString()
  file: 'robots' | 'sitemap';
}
