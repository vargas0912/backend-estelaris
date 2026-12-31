const { matchedData } = require('express-validator');
const { handleHttpError, handleCatchError } = require('../utils/handleErorr');
const { getCompanyInfo, updateCompanyInfo } = require('../services/companyInfo');

const getRecord = async (req, res) => {
  try {
    const companyInfo = await getCompanyInfo();

    if (!companyInfo) {
      handleHttpError(res, 'COMPANY_INFO_NOT_FOUND', 404);
      return;
    }

    res.send({ companyInfo });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_COMPANY_INFO', error);
  }
};

const updateRecord = async (req, res) => {
  try {
    const data = matchedData(req);
    const result = await updateCompanyInfo(data);

    if (result && result.data && result.data.msg === 'NOT_FOUND') {
      handleHttpError(res, 'COMPANY_INFO_NOT_FOUND', 404);
      return;
    }

    res.send({ companyInfo: result });
  } catch (error) {
    handleCatchError(res, 'ERROR_UPDATE_COMPANY_INFO', error);
  }
};

module.exports = { getRecord, updateRecord };
