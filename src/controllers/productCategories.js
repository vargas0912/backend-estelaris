const { matchedData } = require('express-validator');
const { handleHttpError, handleServerError, handleCatchError } = require('../utils/handleErorr');
const { getPaginationParams, buildPaginationResponse } = require('../utils/pagination');

const {
  getAllProductCategories,
  getProductCategory,
  addNewProductCategory,
  updateProductCategory,
  deleteProductCategory
} = require('../services/productCategories');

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
    const { productCategories, total } = await getAllProductCategories(page, limit, search);

    res.send(buildPaginationResponse('productCategories', productCategories, total, page, limit));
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

    const productCategory = await getProductCategory(id);

    if (!productCategory) {
      handleHttpError(res, `PRODUCT_CATEGORY ${id} NOT EXISTS`, 404);
      return;
    }

    res.send({ productCategory });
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

    const productCategory = await addNewProductCategory(req);

    res.send({ productCategory });
  } catch (error) {
    handleCatchError(res, 'ERROR_ADDING_RECORD', error);
  }
};

const updateRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const productCategory = await updateProductCategory(req.id, req);

    res.send({ productCategory });
  } catch (error) {
    handleCatchError(res, 'ERROR_UPDATE_RECORD', error);
  }
};

const deleteRecord = async(req, res) => {
  try {
    req = matchedData(req);

    const result = await deleteProductCategory(req.id);
    res.send({ result });
  } catch (error) {
    handleCatchError(res, 'ERROR_DELETE_RECORD', error);
  }
};

module.exports = { getRecord, getRecords, addRecord, updateRecord, deleteRecord };
