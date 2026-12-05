import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { ApprovalStatus } from '@darnozom/shared-types';
import { Organization } from '../organization/entities/organization.entity';
import { Page } from './entities/page.entity';
import { PageService } from './page.service';

describe('PageService', () => {
  let service: PageService;
  const create = jest.fn();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PageService,
        {
          provide: getModelToken(Page.name),
          useValue: { create, findOne: () => ({ exec: async () => null }) },
        },
        {
          provide: getModelToken(Organization.name),
          useValue: { findById: async () => ({ approvalStatus: ApprovalStatus.APPROVED }) },
        },
      ],
    }).compile();

    service = module.get<PageService>(PageService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it.each([
    [undefined, true],
    [false, false],
  ] as const)('uses published=%s to create a page with status %s', async (published, expected) => {
    await service.create({ title: 'Index', slug: 'index', pageData: {}, published });
    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ published: expected }));
  });
});
