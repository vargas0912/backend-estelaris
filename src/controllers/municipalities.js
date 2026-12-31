const { matchedData } = require('express-validator');
const { handleHttpError, handleCatchError } = require('../utils/handleErorr');
const { getPaginationParams, buildPaginationResponse } = require('../utils/pagination');

const { getMunicipality, getMunicipalitiesByStateId, getAll: getAllMunicipalities, addMunicipality, updateMunicipality, deleteMunicipality } = require('../services/municipalities');

/**
 * Obtener detalle de un registro
 * @param {Request} req Request param
 * @param {Response} res Response param
 */
const getById = async(req, res) => {
  try {
    const { id } = matchedData(req);
    const data = await getMunicipality(id);

    if (!data) {
      handleHttpError(res, `MUNICIPALITY ${id} NOT EXISTS`, 404);
      return;
    }

    res.send({ data });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_RECORD', error);
  }
};

const getByStateId = async(req, res) => {
  try {
    const data = matchedData(req);
    const { stateId, search } = data;
    const { page, limit } = getPaginationParams(data);

    const { municipalities, total } = await getMunicipalitiesByStateId(stateId, page, limit, search);

    res.send(buildPaginationResponse('municipalities', municipalities, total, page, limit));
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_RECORD', error);
  }
};

const getAll = async(req, res) => {
  try {
    const { search, limit } = matchedData(req);
    const { municipalities } = await getAllMunicipalities(search, limit);
    res.send({ municipalities });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_RECORDS', error);
  }
};

/**
 * Agregar un nuevo municipio
 * @param {*} req
 * @param {*} res
 */
const addRecord = async(req, res) => {
  try {
    const data = matchedData(req);
    const municipality = await addMunicipality(data);
    res.status(201).send({ municipality });
  } catch (error) {
    handleCatchError(res, 'ERROR_ADDING_RECORD', error);
  }
};

/**
 * Actualizar un municipio
 * @param {*} req
 * @param {*} res
 */
const updateRecord = async(req, res) => {
  try {
    const data = matchedData(req);
    const municipality = await updateMunicipality(data.id, data);

    if (!municipality) {
      handleHttpError(res, `MUNICIPALITY ${data.id} NOT EXISTS`, 404);
      return;
    }

    res.send({ municipality });
  } catch (error) {
    handleCatchError(res, 'ERROR_UPDATE_RECORD', error);
  }
};

/**
 * Eliminar un municipio (soft delete)
 * @param {*} req
 * @param {*} res
 */
const deleteRecord = async(req, res) => {
  try {
    const { id } = matchedData(req);
    const result = await deleteMunicipality(id);

    if (!result) {
      handleHttpError(res, `MUNICIPALITY ${id} NOT EXISTS`, 404);
      return;
    }

    res.send({ result });
  } catch (error) {
    handleCatchError(res, 'ERROR_DELETE_RECORD', error);
  }
};

module.exports = { getById, getByStateId, getAll, addRecord, updateRecord, deleteRecord };
