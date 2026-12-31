const { matchedData } = require('express-validator');
const { handleHttpError, handleServerError, handleCatchError } = require('../utils/handleErorr');
const { getPaginationParams, buildPaginationResponse } = require('../utils/pagination');

const { getAllPositions, getPosition, addNewPosition, updatePosition, deletePosition } = require('../services/positions');

/**
 * Obtener lista de registros
 * @param {*} req Request
 * @param {*} res Response
 */
const getRecords = async(req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const search = data.search ?? '';
    const { positions, total } = await getAllPositions(page, limit, search);

    res.send(buildPaginationResponse('positions', positions, total, page, limit));
  } catch (error) {
    handleServerError(res, 'ERROR_GET_RECORDS', error);
  }
};

/**
 * Obtener detalle de un registro
 * @param {Request} req Request param
 * @param {Response} res Response param
 */
const getRecord = async(req, res) => {
  try {
    const { id } = matchedData(req);

    const position = await getPosition(id);

    if (!position) {
      handleHttpError(res, `POSITION ${id} NOT EXISTS`, 404);
      return;
    }

    res.send({ position });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_RECORD', error);
  }
};

/**
 * Agregar un nuevo registro
 * @param {*} req
 * @param {*} res
 */
const addRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const position = await addNewPosition(req);

    res.send({ position });
  } catch (error) {
    handleCatchError(res, 'ERROR_ADDING_RECORD', error);
  }
};

const updateRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const position = await updatePosition(req.id, req);

    res.send({ position });
  } catch (error) {
    handleCatchError(res, 'ERROR_UPDATE_RECORD', error);
  }
};

const deleteRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const result = await deletePosition(req.id);
    res.send({ result });
  } catch (error) {
    handleCatchError(res, 'ERROR_DELETE_RECORD', error);
  }
};

module.exports = { getRecord, getRecords, addRecord, updateRecord, deleteRecord };
