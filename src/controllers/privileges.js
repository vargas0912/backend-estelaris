const { matchedData } = require('express-validator');

const { handleHttpError, handleForbidden, handleServerError } = require('../utils/handleErorr');
const { users } = require('../models/index');

const {
  getOneUserPrivilege,
  getAllUserPrivileges,
  addNewUserPrivilege,
  deleteUserPrivilege,
  copyPrivilegesFromTemplate,
  getMissingPrivileges,
  getUserPrivilegeIds
} = require('../services/user-privileges');

const {
  getOnePrivilege,
  getAllPrivileges,
  updatePrivilege,
  addPrivilege,
  deletePrivilege,
  getPrivilegeByModule
} = require('../services/privileges');

const addPrivilegeRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const privilege = await addPrivilege(req);

    res.send({ privilege });
  } catch (error) {
    handleHttpError(res, `ERROR_ADDING_RECORD --> ${error}`, 400);
  }
};

const updatePrivilegeRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const privilegeId = req.id;

    const privilege = await updatePrivilege(privilegeId, req);

    res.send({ privilege });
  } catch (error) {
    handleHttpError(res, `ERROR_UPDATE_RECORD --> ${error}`, 400);
  }
};

const deletePrivilegeRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const privilege = await deletePrivilege(req.id);
    res.send({ privilege });
  } catch (error) {
    handleHttpError(res, `ERROR_UPDATE_RECORD --> ${error}`, 400);
  }
};

const getOnePrivilegeRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const privilege = await getOnePrivilege(req.id);

    if (!privilege) {
      res.status(404);
    }

    res.send({ privilege });
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS', error);
  }
};

const getPrivilegesByModuleRecords = async(req, res) => {
  try {
    const data = matchedData(req);
    const privileges = await getPrivilegeByModule(data.module);
    res.send({ privileges });
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS', error);
  }
};

const getAllPrivilegesRecords = async(req, res) => {
  try {
    const privileges = await getAllPrivileges();
    res.send({ privileges });
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS', error);
  }
};

const getAllUserPrivilegesRecords = async(req, res) => {
  try {
    const role = req.user.role;

    req = matchedData(req);
    const privileges = await getAllUserPrivileges(req.id);

    res.send({ role, privileges });
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS', error);
  }
};

const getOneUserPrivilegeRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const privilege = await getOneUserPrivilege(req.userid, req.codename);

    res.send({ privilege });
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS', error);
  }
};

const addUserPrivilegeRecord = async(req, res) => {
  try {
    const body = matchedData(req);
    // eslint-disable-next-line camelcase
    const { user_id } = body;

    // Obtener el usuario objetivo
    // eslint-disable-next-line camelcase
    const targetUser = await users.findByPk(user_id);

    if (!targetUser) {
      handleHttpError(res, 'USER_NOT_EXISTS', 404);
      return;
    }

    // Validar que NO se puede asignar privilegios a superadmin (excepto por otro superadmin)
    const performingUserRole = req.user.role;
    if (
      targetUser.role === 'superadmin' &&
      performingUserRole !== 'superadmin'
    ) {
      handleForbidden(res, 'FORBIDDEN_CANNOT_MODIFY_SUPERADMIN_PRIVILEGES');
      return;
    }

    // Nadie puede dar un privilegio que no tiene (evita que un admin se dé todos)
    if (performingUserRole !== 'superadmin') {
      const missing = await getMissingPrivileges(req.user.id, [body.privilege_id]);
      if (missing.length > 0) {
        handleForbidden(res, 'FORBIDDEN_CANNOT_GRANT_UNOWNED_PRIVILEGES');
        return;
      }
    }

    // Proceder con la asignación
    const privilege = await addNewUserPrivilege(body);

    res.send({ privilege });
  } catch (error) {
    handleHttpError(res, `ERROR_ADDING_RECORD --> ${error}`, 400);
  }
};

const copyPrivilegesFromTemplateRecord = async(req, res) => {
  try {
    const body = matchedData(req);
    // eslint-disable-next-line camelcase
    const { user_id, template_user_id } = body;

    // eslint-disable-next-line camelcase
    const [targetUser, templateUser] = await Promise.all([
      users.findByPk(user_id),
      users.findByPk(template_user_id)
    ]);

    if (!targetUser) {
      handleHttpError(res, 'USER_NOT_EXISTS', 404);
      return;
    }

    if (!templateUser) {
      handleHttpError(res, 'TEMPLATE_USER_NOT_EXISTS', 404);
      return;
    }

    const performingUserRole = req.user.role;
    if (
      (templateUser.role === 'superadmin' || targetUser.role === 'superadmin') &&
      performingUserRole !== 'superadmin'
    ) {
      handleForbidden(res, 'FORBIDDEN_CANNOT_MODIFY_SUPERADMIN_PRIVILEGES');
      return;
    }

    // Copiar de otro usuario no puede dar privilegios que quien copia no tiene
    if (performingUserRole !== 'superadmin') {
      // eslint-disable-next-line camelcase
      const templateIds = await getUserPrivilegeIds(template_user_id);
      const missing = await getMissingPrivileges(req.user.id, templateIds);
      if (missing.length > 0) {
        handleForbidden(res, 'FORBIDDEN_CANNOT_GRANT_UNOWNED_PRIVILEGES');
        return;
      }
    }

    // eslint-disable-next-line camelcase
    const copied = await copyPrivilegesFromTemplate(template_user_id, user_id);

    res.status(201).send({ copied });
  } catch (error) {
    handleHttpError(res, `ERROR_COPYING_PRIVILEGES --> ${error}`, 400);
  }
};

const deleteUserPrivilegeRecord = async(req, res) => {
  try {
    const body = matchedData(req);
    const { userid, pid } = body;

    // Obtener el usuario objetivo
    const targetUser = await users.findByPk(userid);

    if (!targetUser) {
      handleHttpError(res, 'USER_NOT_EXISTS', 404);
      return;
    }

    // Validar que NO se puede eliminar privilegios de superadmin (excepto por otro superadmin)
    const performingUserRole = req.user.role;
    if (
      targetUser.role === 'superadmin' &&
      performingUserRole !== 'superadmin'
    ) {
      handleForbidden(res, 'FORBIDDEN_CANNOT_MODIFY_SUPERADMIN_PRIVILEGES');
      return;
    }

    // Proceder con la eliminación
    const result = await deleteUserPrivilege(userid, pid);

    res.send({ result });
  } catch (error) {
    handleHttpError(res, `ERROR_UPDATE_RECORD --> ${error}`, 400);
  }
};

module.exports = {
  addUserPrivilegeRecord, // UserPrivilege
  getAllUserPrivilegesRecords,
  getOneUserPrivilegeRecord,
  deleteUserPrivilegeRecord,
  copyPrivilegesFromTemplateRecord,
  getOnePrivilegeRecord, // Privielges
  getAllPrivilegesRecords,
  getPrivilegesByModuleRecords,
  addPrivilegeRecord,
  updatePrivilegeRecord,
  deletePrivilegeRecord
};
