const { matchedData } = require('express-validator');
const { handleHttpError, handleCatchError } = require('../utils/handleErorr');
const { getSystemSettings, getSystemSetting, getAppConfigSettings, updateSystemSetting } = require('../services/systemSettings');

const getRecords = async (req, res) => {
  try {
    const data = matchedData(req);
    const category = data.category || undefined;
    const settings = await getSystemSettings(category);
    res.send({ settings });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_SETTINGS', error);
  }
};

const getRecord = async (req, res) => {
  try {
    const { key } = req.params;
    const setting = await getSystemSetting(key);

    if (!setting) {
      handleHttpError(res, `SETTING ${key} NOT_FOUND`, 404);
      return;
    }

    res.send({ setting });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_SETTING', error);
  }
};

const getAppConfig = async (req, res) => {
  try {
    const settings = await getAppConfigSettings();
    res.send({ settings });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_APP_CONFIG', error);
  }
};

const updateRecord = async (req, res) => {
  try {
    const { key } = req.params;
    const { value } = matchedData(req);

    const result = await updateSystemSetting(key, value);

    if (result && result.data && result.data.msg === 'NOT_FOUND') {
      handleHttpError(res, `SETTING ${key} NOT_FOUND`, 404);
      return;
    }

    res.send({ setting: result });
  } catch (error) {
    handleCatchError(res, 'ERROR_UPDATE_SETTING', error);
  }
};

module.exports = { getRecords, getRecord, getAppConfig, updateRecord };
