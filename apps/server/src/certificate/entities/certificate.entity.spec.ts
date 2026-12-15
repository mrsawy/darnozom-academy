/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles */
import { CertificateSchema } from './certificate.entity';
import { CounterSchema } from './counter.entity';
import { LevelSchema } from 'src/academics/level/entities/level.entity';
import { GroupStudentSchema } from 'src/academics/group/entities/group.entity';
import { OrganizationSchema } from 'src/organization/entities/organization.entity';

describe('certificate schemas and entities', () => {
  it('defines Certificate schema with a unique index on { studentId: 1, scopeKey: 1 }', () => {
    expect(CertificateSchema).toBeDefined();
    const indexes = CertificateSchema.indexes();
    const hasUniqueScope = indexes.some(([idx, opts]) => idx.studentId === 1 && idx.scopeKey === 1 && opts?.unique === true);
    expect(hasUniqueScope).toBe(true);
    // A student can hold a program, a level and a group certificate from one group.
    expect(indexes.some(([idx, opts]) => idx.groupId === 1 && idx.studentId === 1 && opts?.unique === true)).toBe(false);

    const hasOrgStatus = indexes.some(([idx]) => idx.organizationId === 1 && idx.status === 1);
    expect(hasOrgStatus).toBe(true);
  });

  it('defines Counter schema with compound index on { organizationId: 1, key: 1 }', () => {
    expect(CounterSchema).toBeDefined();
    const indexes = CounterSchema.indexes();
    const hasUniqueOrgKey = indexes.some(([idx, opts]) => idx.organizationId === 1 && idx.key === 1 && opts?.unique === true);
    expect(hasUniqueOrgKey).toBe(true);
  });

  it('includes certificateRules in Level schema', () => {
    const paths = LevelSchema.paths;
    expect(paths['certificateRules']).toBeDefined();
    const rulesPaths = (paths['certificateRules'] as any).schema.paths;
    expect(rulesPaths['minAttendancePercent']).toBeDefined();
    expect(rulesPaths['minHomeworkAverage']).toBeDefined();
    expect(rulesPaths['requireExamPass']).toBeDefined();
    expect(rulesPaths['requireFullyPaid']).toBeDefined();
  });

  it('includes finalResult fields in GroupStudent schema', () => {
    const paths = GroupStudentSchema.paths;
    expect(paths['finalResult']).toBeDefined();
    expect(paths['finalResultBy']).toBeDefined();
    expect(paths['finalResultAt']).toBeDefined();
  });

  it('includes shortCode in Organization schema', () => {
    const paths = OrganizationSchema.paths;
    expect(paths['shortCode']).toBeDefined();
  });
});
