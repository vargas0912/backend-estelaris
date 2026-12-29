jest.mock('../../models/index', () => ({
  userBranches: { findAll: jest.fn() },
  users: { count: jest.fn() }
}));
jest.mock('../../middlewares/session', () => jest.fn((req, res, next) => next()));

const { userBranches, users } = require('../../models/index');
const authMiddleware = require('../../middlewares/session');
const { getAllowedBranchIds, canAccessBranch } = require('../../utils/branchAccess');
const conditionalAuthForSuperAdmin = require('../../middlewares/conditionalAuth');
const { ROLE } = require('../../constants/roles');

describe('[branchAccess] sucursales permitidas del usuario', () => {
  beforeEach(() => jest.clearAllMocks());

  test('superadmin no tiene límite y no consulta la base', async() => {
    const req = { user: { id: 1, role: ROLE.SUPERADMIN } };
    expect(await getAllowedBranchIds(req)).toBeNull();
    expect(await canAccessBranch(req, 99)).toBe(true);
    expect(userBranches.findAll).not.toHaveBeenCalled();
  });

  test('admin solo accede a sus sucursales asignadas', async() => {
    userBranches.findAll.mockResolvedValue([{ branch_id: 2 }, { branch_id: 3 }]);
    const req = { user: { id: 5, role: ROLE.ADMIN } };

    expect(await canAccessBranch(req, 2)).toBe(true);
    expect(await canAccessBranch(req, '3')).toBe(true);
    expect(await canAccessBranch(req, 1)).toBe(false);
    // Una sola consulta por petición
    expect(userBranches.findAll).toHaveBeenCalledTimes(1);
  });

  test('usuario sin sucursales no accede a ninguna', async() => {
    userBranches.findAll.mockResolvedValue([]);
    const req = { user: { id: 6, role: ROLE.USER } };

    expect(await getAllowedBranchIds(req)).toEqual([]);
    expect(await canAccessBranch(req, 1)).toBe(false);
  });
});

describe('[conditionalAuth] alta pública de superadmin', () => {
  beforeEach(() => jest.clearAllMocks());

  test('cuenta también superadmins borrados para no reabrir el alta pública', async() => {
    users.count.mockResolvedValue(1);
    const req = {};
    const next = jest.fn();

    await conditionalAuthForSuperAdmin(req, {}, next);

    expect(users.count).toHaveBeenCalledWith(expect.objectContaining({ paranoid: false }));
    expect(authMiddleware).toHaveBeenCalled();
    expect(req.isBootstrap).toBeUndefined();
  });

  test('sin ningún superadmin, ni borrado, permite el bootstrap', async() => {
    users.count.mockResolvedValue(0);
    const req = {};
    const next = jest.fn();

    await conditionalAuthForSuperAdmin(req, {}, next);

    expect(req.isBootstrap).toBe(true);
    expect(next).toHaveBeenCalled();
    expect(authMiddleware).not.toHaveBeenCalled();
  });
});
