import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetCachedJson,
  mockSetCachedJson,
  mockDeleteCacheKey,
  mockDbWhere,
  mockDbInsertReturning,
  mockDbUpdateWhere,
  mockDbDeleteWhere,
  mockRecordAuditEvent,
} = vi.hoisted(() => ({
  mockGetCachedJson: vi.fn(),
  mockSetCachedJson: vi.fn(),
  mockDeleteCacheKey: vi.fn(),
  mockDbWhere: vi.fn(),
  mockDbInsertReturning: vi.fn(),
  mockDbUpdateWhere: vi.fn(),
  mockDbDeleteWhere: vi.fn(),
  mockRecordAuditEvent: vi.fn(),
}));

vi.mock("@/lib/redis", () => ({
  getCachedJson: mockGetCachedJson,
  setCachedJson: mockSetCachedJson,
  deleteCacheKey: mockDeleteCacheKey,
  rolePermissionsCacheKey: (roleId: string) => `cache:role_permissions:${roleId}`,
  userContextCacheKey: (userId: string) => `cache:user_ctx:${userId}`,
}));

vi.mock("@/server/db", () => {
  const selectChain = () => {
    const promise = mockDbWhere();
    return {
      limit: () => promise,
      orderBy: () => promise,
      then: (
        onFulfilled?: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => Promise.resolve(promise).then(onFulfilled, onRejected),
    };
  };

  const tx = {
    select: () => ({
      from: () => ({
        where: selectChain,
        innerJoin: () => ({
          where: selectChain,
        }),
      }),
    }),
    insert: () => ({
      values: () => ({
        returning: mockDbInsertReturning,
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: (clause: unknown) => {
          mockDbUpdateWhere(values, clause);
          return Promise.resolve([]);
        },
      }),
    }),
  };

  return {
    db: {
      select: () => ({
        from: () => ({
          where: selectChain,
          innerJoin: () => ({
            where: selectChain,
          }),
        }),
      }),
      insert: () => ({
        values: () => ({
          returning: mockDbInsertReturning,
        }),
      }),
      delete: () => ({
        where: mockDbDeleteWhere,
      }),
      transaction: async <T>(fn: (arg: typeof tx) => Promise<T>) => fn(tx),
    },
  };
});

vi.mock("@/server/services/audit", () => ({
  recordAuditEvent: mockRecordAuditEvent,
}));

import type { AuthenticatedUserContext } from "@/server/auth/context";
import { buildDefaultPermissionMatrix } from "@/server/auth/rbac";
import { appRouter } from "@/server/api/root";
import { resolveDocumentEmployeeScope } from "@/server/api/routers/documents";
import {
  MAX_DOCUMENT_SIZE_BYTES,
  PRESIGNED_GET_TTL_SECONDS,
  PRESIGNED_PUT_TTL_SECONDS,
  classifyExpiryBucket,
  validateDocumentUpload,
} from "@/server/lib/storage";

const ACTOR_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";

const SAMPLE_USER: AuthenticatedUserContext = {
  id: ACTOR_ID,
  employeeCode: "EMP-001",
  email: "field@rami.local",
  fullName: "Field Employee",
  roleId: "33333333-3333-4333-8333-333333333333",
  roleName: "Field Staff",
  isSystemRole: false,
  status: "ACTIVE",
  tokenVersion: 1,
};

function createCaller(user: AuthenticatedUserContext | null) {
  return appRouter.createCaller({
    req: new Request("http://localhost/api/trpc"),
    user,
  });
}

describe("Document storage validation & expiry bucketing", () => {
  it("validateDocumentUpload accepts PDF, JPEG, PNG, and WEBP up to 10 MB", () => {
    for (const mimeType of [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
    ]) {
      expect(
        validateDocumentUpload({
          fileName: "doc.pdf",
          mimeType,
          fileSizeBytes: 1024,
        }),
      ).toEqual({ ok: true });
    }

    expect(
      validateDocumentUpload({
        fileName: "max.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: MAX_DOCUMENT_SIZE_BYTES,
      }),
    ).toEqual({ ok: true });
  });

  it("validateDocumentUpload rejects unsupported MIME types and invalid sizes", () => {
    expect(() =>
      validateDocumentUpload({
        fileName: "payload.html",
        mimeType: "text/html",
        fileSizeBytes: 512,
      }),
    ).toThrow(/Unsupported file type/);

    expect(() =>
      validateDocumentUpload({
        fileName: "malware.exe",
        mimeType: "application/x-msdownload",
        fileSizeBytes: 512,
      }),
    ).toThrow(/Unsupported file type/);

    expect(() =>
      validateDocumentUpload({
        fileName: "empty.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: 0,
      }),
    ).toThrow(/between 1 byte and 10 MB/);

    expect(() =>
      validateDocumentUpload({
        fileName: "huge.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: MAX_DOCUMENT_SIZE_BYTES + 1,
      }),
    ).toThrow(/between 1 byte and 10 MB/);
  });

  it("classifyExpiryBucket categorizes null, expired, 7d, 15d, 30d, and valid dates", () => {
    const now = new Date("2026-06-01T10:00:00.000Z");

    expect(classifyExpiryBucket(null, now)).toBe("none");
    expect(classifyExpiryBucket(new Date("2026-05-31T23:59:59.000Z"), now)).toBe(
      "expired",
    );
    expect(classifyExpiryBucket(new Date("2026-06-04T00:00:00.000Z"), now)).toBe(
      "7d",
    );
    expect(classifyExpiryBucket(new Date("2026-06-13T00:00:00.000Z"), now)).toBe(
      "15d",
    );
    expect(classifyExpiryBucket(new Date("2026-06-26T00:00:00.000Z"), now)).toBe(
      "30d",
    );
    expect(classifyExpiryBucket(new Date("2026-07-31T00:00:00.000Z"), now)).toBe(
      "valid",
    );
  });

  it("presigned TTL constants match 300s PUT and 120s GET", () => {
    expect(PRESIGNED_PUT_TTL_SECONDS).toBe(300);
    expect(PRESIGNED_GET_TTL_SECONDS).toBe(120);
  });
});

describe("Document RBAC scoping & versioning", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolveDocumentEmployeeScope enforces own vs all scoping", () => {
    expect(resolveDocumentEmployeeScope("own", ACTOR_ID, OTHER_USER_ID)).toBe(
      ACTOR_ID,
    );
    expect(resolveDocumentEmployeeScope("own", ACTOR_ID, undefined)).toBe(
      ACTOR_ID,
    );
    expect(resolveDocumentEmployeeScope("all", ACTOR_ID, OTHER_USER_ID)).toBe(
      OTHER_USER_ID,
    );
    expect(resolveDocumentEmployeeScope("all", ACTOR_ID, undefined)).toBeUndefined();
  });

  it("documents.getDownloadUrl rejects access to another employee document under own scope", async () => {
    const matrix = buildDefaultPermissionMatrix();
    matrix.documents.canView = true;
    matrix.documents.scope = "own";
    mockGetCachedJson.mockResolvedValueOnce(matrix);

    const docId = "44444444-4444-4444-8444-444444444444";
    mockDbWhere.mockResolvedValueOnce([
      {
        id: docId,
        employeeId: OTHER_USER_ID,
        category: "PASSPORT",
        fileName: "passport.pdf",
        storageKey: `documents/${OTHER_USER_ID}/passport.pdf`,
        mimeType: "application/pdf",
        fileSizeBytes: 2048,
        version: 1,
        isLatest: true,
      },
    ]);

    const caller = createCaller(SAMPLE_USER);
    await expect(
      caller.documents.getDownloadUrl({ id: docId, disposition: "inline" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(mockRecordAuditEvent).not.toHaveBeenCalled();
  });

  it("documents.replaceDocument increments version, flips isLatest, and links replacedById", async () => {
    const matrix = buildDefaultPermissionMatrix();
    matrix.documents.canEdit = true;
    matrix.documents.scope = "all";
    mockGetCachedJson.mockResolvedValueOnce(matrix);

    const oldDocId = "55555555-5555-4555-8555-555555555555";
    const newDocId = "66666666-6666-4666-8666-666666666666";

    mockDbWhere.mockResolvedValueOnce([
      {
        id: oldDocId,
        employeeId: OTHER_USER_ID,
        category: "NATIONAL_ID",
        fileName: "id-v1.png",
        storageKey: `documents/${OTHER_USER_ID}/id-v1.png`,
        mimeType: "image/png",
        fileSizeBytes: 1024,
        version: 1,
        isLatest: true,
        replacedById: null,
      },
    ]);

    mockDbInsertReturning.mockResolvedValueOnce([
      {
        id: newDocId,
        employeeId: OTHER_USER_ID,
        uploadedById: ACTOR_ID,
        category: "NATIONAL_ID",
        fileName: "id-v2.png",
        storageKey: `documents/${OTHER_USER_ID}/id-v2.png`,
        mimeType: "image/png",
        fileSizeBytes: 2048,
        version: 2,
        isLatest: true,
        replacedById: null,
      },
    ]);

    const caller = createCaller(SAMPLE_USER);
    const result = await caller.documents.replaceDocument({
      documentId: oldDocId,
      fileName: "id-v2.png",
      storageKey: `documents/${OTHER_USER_ID}/id-v2.png`,
      mimeType: "image/png",
      fileSizeBytes: 2048,
    });

    expect(result.id).toBe(newDocId);
    expect(result.version).toBe(2);
    expect(result.isLatest).toBe(true);
    expect(mockDbUpdateWhere).toHaveBeenCalledWith(
      expect.objectContaining({
        isLatest: false,
        replacedById: newDocId,
      }),
      expect.anything(),
    );
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: ACTOR_ID,
        action: "DOCUMENT_REPLACED",
        targetType: "document",
        targetId: newDocId,
      }),
    );
  });
});
