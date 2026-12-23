import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CreateStudentUseCase, type CreateStudentRequest } from './CreateStudentUseCase.js';
import { mockDeep } from 'vitest-mock-extended';
import type { IStudentRepository } from '../../domain/repositories/IStudentRepository.js';
import type { IUserRepository } from '../../domain/repositories/IUserRepository.js';
import type { ISppTariffRepository } from '../../domain/repositories/ISppTariffRepository.js';
import type { IPasswordHasher } from '../ports/IPasswordHasher.js';
import { Student } from '../../domain/entities/Student.js';
import { User } from '../../domain/entities/User.js';

describe('CreateStudentUseCase', () => {
  let createStudentUseCase: CreateStudentUseCase;
  const mockStudentRepository = mockDeep<IStudentRepository>();
  const mockUserRepository = mockDeep<IUserRepository>();
  const mockSppTariffRepository = mockDeep<ISppTariffRepository>();
  const mockPasswordHasher = mockDeep<IPasswordHasher>();

  beforeEach(() => {
    createStudentUseCase = new CreateStudentUseCase(
      mockStudentRepository,
      mockUserRepository,
      mockSppTariffRepository,
      mockPasswordHasher
    );
    vi.clearAllMocks();
  });

  const studentData: CreateStudentRequest = {
    studentNumber: '12345',
    name: 'John Doe',
    className: '10A',
    schoolUnitId: 1,
    enrollmentYear: 2023,
    discountAmount: 15000,
    parentName: 'Parent Doe',
    parentPhoneNumber: '08123456789',
    parentEmail: 'parent@example.com',
  };

  const mockTariff = {
    id: 1,
    schoolUnitId: 1,
    year: 2023,
    amount: 500000,
  };

  it('should create a student with a new parent account', async () => {
    mockStudentRepository.findByStudentNumber.mockResolvedValue(null);
    mockSppTariffRepository.findByUnitAndYear.mockResolvedValue(mockTariff);
    mockUserRepository.findByPhoneNumber.mockResolvedValue(null);
    mockPasswordHasher.hash.mockResolvedValue('hashedPassword');

    const expectedStudent = new Student(
      1,
      studentData.studentNumber,
      studentData.name,
      studentData.className,
      studentData.schoolUnitId,
      10, // parentId
      studentData.enrollmentYear,
      studentData.discountAmount
    );
    mockStudentRepository.create.mockResolvedValue(expectedStudent);

    const result = await createStudentUseCase.execute(studentData);

    expect(result).toBeInstanceOf(Student);
    expect(result).toEqual(expectedStudent);
    expect(mockPasswordHasher.hash).toHaveBeenCalledWith('parent123');
    expect(mockStudentRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        studentNumber: studentData.studentNumber,
        parentId: undefined, // It will be undefined because it's passed as second argument data
      }),
      expect.objectContaining({
        name: studentData.parentName,
        passwordHash: 'hashedPassword',
      })
    );
  });

  it('should create a student with an existing parent account', async () => {
    const existingParent = new User(10, 'Parent Doe', 'parent@example.com', '08123456789', 'hash', 'PARENT', null);
    mockStudentRepository.findByStudentNumber.mockResolvedValue(null);
    mockSppTariffRepository.findByUnitAndYear.mockResolvedValue(mockTariff);
    mockUserRepository.findByPhoneNumber.mockResolvedValue(existingParent);

    const expectedStudent = new Student(
      1,
      studentData.studentNumber,
      studentData.name,
      studentData.className,
      studentData.schoolUnitId,
      10,
      studentData.enrollmentYear,
      studentData.discountAmount
    );
    mockStudentRepository.create.mockResolvedValue(expectedStudent);

    const result = await createStudentUseCase.execute(studentData);

    expect(result).toEqual(expectedStudent);
    expect(mockPasswordHasher.hash).not.toHaveBeenCalled();
    expect(mockStudentRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        parentId: 10,
      }),
      undefined
    );
  });

  it('should throw error if student number already exists', async () => {
    mockStudentRepository.findByStudentNumber.mockResolvedValue({ id: 1 } as any);

    await expect(createStudentUseCase.execute(studentData)).rejects.toThrow(
      'Gagal: Nomor induk siswa (NIS) sudah terdaftar'
    );
  });

  it('should auto-create default SPP tariff if not configured', async () => {
    mockStudentRepository.findByStudentNumber.mockResolvedValue(null);
    mockSppTariffRepository.findByUnitAndYear.mockResolvedValue(null);
    mockSppTariffRepository.create.mockResolvedValue({ id: 99, schoolUnitId: 1, enrollmentYear: 2023, amount: 150000 } as any);
    const existingParent = new User(10, 'Parent Doe', 'parent@example.com', '08123456789', 'hash', 'PARENT', null);
    const expectedStudent = new Student(
      1,
      studentData.studentNumber,
      studentData.name,
      studentData.className,
      studentData.schoolUnitId,
      10,
      studentData.enrollmentYear,
      studentData.discountAmount
    );
    mockUserRepository.findByPhoneNumber.mockResolvedValue(existingParent);
    mockStudentRepository.create.mockResolvedValue(expectedStudent);

    const result = await createStudentUseCase.execute(studentData);
    expect(mockSppTariffRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        schoolUnitId: studentData.schoolUnitId,
        enrollmentYear: studentData.enrollmentYear,
        amount: 150000,
      })
    );
    expect(result).toBeDefined();
  });

  it('should use DDMMYYYY from birthDate as default parent password when provided', async () => {
    mockStudentRepository.findByStudentNumber.mockResolvedValue(null);
    mockSppTariffRepository.findByUnitAndYear.mockResolvedValue(mockTariff);
    mockUserRepository.findByPhoneNumber.mockResolvedValue(null);
    mockPasswordHasher.hash.mockResolvedValue('hashedBirthDate');

    const expectedStudent = new Student(
      2,
      studentData.studentNumber,
      studentData.name,
      studentData.className,
      studentData.schoolUnitId,
      11,
      studentData.enrollmentYear,
      studentData.discountAmount
    );
    mockStudentRepository.create.mockResolvedValue(expectedStudent);

    await createStudentUseCase.execute({
      ...studentData,
      birthDate: '2015-08-17',
    });

    expect(mockPasswordHasher.hash).toHaveBeenCalledWith('17082015');
  });

  it('should pad single-digit day/month in DD/MM/YYYY birthDate and fallback to parent123 when empty', async () => {
    mockStudentRepository.findByStudentNumber.mockResolvedValue(null);
    mockSppTariffRepository.findByUnitAndYear.mockResolvedValue(mockTariff);
    mockUserRepository.findByPhoneNumber.mockResolvedValue(null);
    mockPasswordHasher.hash.mockResolvedValue('hashedPassword');
    mockStudentRepository.create.mockResolvedValue(
      new Student(3, studentData.studentNumber, studentData.name, studentData.className, 1, 12, 2023, 0)
    );

    await createStudentUseCase.execute({
      ...studentData,
      birthDate: '5/7/2016',
    });
    expect(mockPasswordHasher.hash).toHaveBeenCalledWith('05072016');

    vi.clearAllMocks();
    mockStudentRepository.findByStudentNumber.mockResolvedValue(null);
    mockSppTariffRepository.findByUnitAndYear.mockResolvedValue(mockTariff);
    mockUserRepository.findByPhoneNumber.mockResolvedValue(null);
    mockPasswordHasher.hash.mockResolvedValue('hashedFallback');
    mockStudentRepository.create.mockResolvedValue(
      new Student(4, studentData.studentNumber, studentData.name, studentData.className, 1, 13, 2023, 0)
    );

    await createStudentUseCase.execute({
      ...studentData,
      birthDate: '   ',
    });
    expect(mockPasswordHasher.hash).toHaveBeenCalledWith('parent123');
  });
});
