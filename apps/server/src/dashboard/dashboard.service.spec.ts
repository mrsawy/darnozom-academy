/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles */
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { CertificateStatus, CertificateType } from '@darnozom/shared-types';
import { getModelToken } from '@nestjs/mongoose';
import { DashboardService } from './dashboard.service';
import { Group } from '../academics/group/entities/group.entity';
import { Session } from '../academics/session/entities/session.entity';
import { Task } from '../academics/task/entities/task.entity';
import { CourseContent } from '../course/entities/course-content.entity';
import { ContentVersion } from '../course/entities/content-version.entity';
import { FamilyPayment } from '../billing/entities/payment.entity';
import { LedgerEntry } from '../billing/entities/ledger-entry.entity';
import { PayStatement } from '../payroll/entities/pay-statement.entity';
import { Certificate } from '../certificate/entities/certificate.entity';
import { User } from '../user/entities/user.entity';
import { Program } from '../academics/program/entities/program.entity';
import { Course } from '../course/entities/course.entity';

const mockModel = () => ({
  countDocuments: jest.fn().mockResolvedValue(0),
  aggregate: jest.fn().mockResolvedValue([]),
  find: jest.fn().mockReturnValue({
    sort: jest.fn().mockReturnValue({
      limit: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([]),
      }),
      lean: jest.fn().mockResolvedValue([]),
    }),
    lean: jest.fn().mockResolvedValue([]),
  }),
  findOne: jest.fn().mockReturnValue({
    sort: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue(null),
    }),
    lean: jest.fn().mockResolvedValue(null),
  }),
  findById: jest.fn().mockReturnValue({
    lean: jest.fn().mockResolvedValue(null),
  }),
});

/** A model whose find() resolves `rows` however the query is chained. */
const finds = (rows: unknown[]) => {
  const query: any = { select: jest.fn(), lean: jest.fn().mockResolvedValue(rows) };
  query.select.mockReturnValue(query);
  return jest.fn().mockReturnValue(query);
};

describe('DashboardService', () => {
  let service: DashboardService;
  let models: Record<string, any>;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: getModelToken(Group.name), useFactory: mockModel },
        { provide: getModelToken(Session.name), useFactory: mockModel },
        { provide: getModelToken(Task.name), useFactory: mockModel },
        { provide: getModelToken(CourseContent.name), useFactory: mockModel },
        { provide: getModelToken(ContentVersion.name), useFactory: mockModel },
        { provide: getModelToken(FamilyPayment.name), useFactory: mockModel },
        { provide: getModelToken(LedgerEntry.name), useFactory: mockModel },
        { provide: getModelToken(PayStatement.name), useFactory: mockModel },
        { provide: getModelToken(Certificate.name), useFactory: mockModel },
        { provide: getModelToken(User.name), useFactory: mockModel },
        { provide: getModelToken(Program.name), useFactory: mockModel },
        { provide: getModelToken(Course.name), useFactory: mockModel },
      ],
    }).compile();
    service = module.get(DashboardService);
    models = Object.fromEntries([Group, Certificate, Program, Session, User].map((entity) => [entity.name, module.get(getModelToken(entity.name))]));
  });

  it('getAdminCounts returns zero counts for empty collections', async () => {
    const result = await service.getAdminCounts('507f1f77bcf86cd799439012', '507f1f77bcf86cd799439011', []);
    expect(result.openTasks).toBe(0);
  });

  it('getTeacherDashboard returns empty sessions for empty collection', async () => {
    const result = await service.getTeacherDashboard('507f1f77bcf86cd799439012', '507f1f77bcf86cd799439011');
    expect(result.sessions).toHaveLength(0);
  });

  it('getParentDashboard returns empty children for empty collection', async () => {
    const result = await service.getParentDashboard('507f1f77bcf86cd799439013', '507f1f77bcf86cd799439011');
    expect(result.children).toHaveLength(0);
  });

  describe('getAdminOverview certificates', () => {
    const programId = new Types.ObjectId();
    const otherProgramId = new Types.ObjectId();

    it('counts issued certificates in total, by type and per program', async () => {
      models[Program.name].find = finds([
        { _id: programId, name: 'Sharia' },
        { _id: otherProgramId, name: 'Quran' },
      ]);
      models[Group.name].find = finds([]);
      models[Session.name].find = finds([]);
      models[Certificate.name].find = finds([
        { programId, type: CertificateType.PROGRAM },
        { programId, type: CertificateType.GROUP },
        { programId, type: CertificateType.GROUP },
        { programId: otherProgramId, type: CertificateType.LEVEL },
      ]);

      const overview = await service.getAdminOverview('507f1f77bcf86cd799439011');

      expect(overview.certificates).toEqual({ issued: 4, byType: { PROGRAM: 1, LEVEL: 1, GROUP: 2 } });
      expect(Object.fromEntries(overview.programs.map((p) => [p.name, p.certificates]))).toEqual({ Sharia: 3, Quran: 1 });
    });

    it('asks only for the organization’s issued certificates', async () => {
      models[Program.name].find = finds([]);
      models[Group.name].find = finds([]);
      models[Session.name].find = finds([]);
      models[Certificate.name].find = finds([]);

      const overview = await service.getAdminOverview('507f1f77bcf86cd799439011');

      expect(models[Certificate.name].find).toHaveBeenCalledWith({
        organizationId: new Types.ObjectId('507f1f77bcf86cd799439011'),
        status: CertificateStatus.ISSUED,
      });
      expect(overview.certificates).toEqual({ issued: 0, byType: { PROGRAM: 0, LEVEL: 0, GROUP: 0 } });
    });
  });
});
