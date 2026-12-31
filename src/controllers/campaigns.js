const { matchedData } = require('express-validator');
const { handleHttpError, handleCatchError } = require('../utils/handleErorr');
const { getPaginationParams } = require('../utils/pagination');
const campaignsService = require('../services/campaigns');
const { getCampaignDiscountsForBranch } = require('../services/salePricing');
const {
  ERROR_CAMPAIGN_NOT_FOUND,
  ERROR_BRANCH_NOT_IN_CAMPAIGN
} = require('../constants/campaigns');

/**
 * Obtiene todas las campañas con filtros opcionales
 */
const getCampaigns = async (req, res) => {
  try {
    const data = matchedData(req);
    const { page, limit } = getPaginationParams(data);
    const { campaigns, total } = await campaignsService.getAllCampaigns(data, page, limit);

    res.status(200).json({
      ok: true,
      data: campaigns,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) }
    });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_CAMPAIGNS', error);
  }
};

/**
 * Obtiene solo las campañas activas
 */
const getActiveCampaigns = async (req, res) => {
  try {
    const { page, limit } = getPaginationParams(matchedData(req));
    const { campaigns, total } = await campaignsService.getActiveCampaigns(page, limit);

    res.status(200).json({
      ok: true,
      data: campaigns,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) }
    });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_ACTIVE_CAMPAIGNS', error);
  }
};

/**
 * Descuentos de campaña vigentes en una sucursal, uno por producto,
 * ya con el descuento propio de la sucursal cuando lo tiene.
 */
const getSaleCampaignDiscounts = async (req, res) => {
  try {
    const { branch_id: branchId } = matchedData(req);
    const data = await getCampaignDiscountsForBranch(branchId);
    res.status(200).json({ ok: true, data });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_ACTIVE_CAMPAIGNS', error);
  }
};

/**
 * Obtiene una campaña por ID
 */
const getCampaign = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const campaign = await campaignsService.getCampaign(id);

    if (!campaign) {
      return handleHttpError(res, ERROR_CAMPAIGN_NOT_FOUND, 404);
    }

    res.status(200).json({
      ok: true,
      data: campaign
    });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_CAMPAIGN', error);
  }
};

/**
 * Crea una nueva campaña
 */
const createCampaign = async (req, res) => {
  try {
    const data = matchedData(req);
    const campaign = await campaignsService.addNewCampaign(data);

    res.status(201).json({
      ok: true,
      data: campaign
    });
  } catch (error) {
    if (error.name === 'SequelizeValidationError') {
      return handleHttpError(res, error.errors[0].message, 400);
    }
    handleCatchError(res, 'ERROR_CREATE_CAMPAIGN', error);
  }
};

/**
 * Actualiza una campaña
 */
const updateCampaign = async (req, res) => {
  try {
    const { id, ...data } = matchedData(req);
    const campaign = await campaignsService.updateCampaign(id, data);

    if (!campaign) {
      return handleHttpError(res, ERROR_CAMPAIGN_NOT_FOUND, 404);
    }

    res.status(200).json({
      ok: true,
      data: campaign
    });
  } catch (error) {
    if (error.name === 'SequelizeValidationError') {
      return handleHttpError(res, error.errors[0].message, 400);
    }
    handleCatchError(res, 'ERROR_UPDATE_CAMPAIGN', error);
  }
};

/**
 * Activa una campaña
 */
const activateCampaign = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const campaign = await campaignsService.activateCampaign(id);

    if (!campaign) {
      return handleHttpError(res, ERROR_CAMPAIGN_NOT_FOUND, 404);
    }

    res.status(200).json({
      ok: true,
      data: campaign
    });
  } catch (error) {
    handleCatchError(res, 'ERROR_ACTIVATE_CAMPAIGN', error);
  }
};

/**
 * Desactiva una campaña
 */
const deactivateCampaign = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const campaign = await campaignsService.deactivateCampaign(id);

    if (!campaign) {
      return handleHttpError(res, ERROR_CAMPAIGN_NOT_FOUND, 404);
    }

    res.status(200).json({
      ok: true,
      data: campaign
    });
  } catch (error) {
    handleCatchError(res, 'ERROR_DEACTIVATE_CAMPAIGN', error);
  }
};

/**
 * Elimina una campaña
 */
const deleteCampaign = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const deleted = await campaignsService.deleteCampaign(id);

    if (!deleted) {
      return handleHttpError(res, ERROR_CAMPAIGN_NOT_FOUND, 404);
    }

    res.status(200).json({
      ok: true,
      message: 'Campaña eliminada correctamente'
    });
  } catch (error) {
    handleCatchError(res, 'ERROR_DELETE_CAMPAIGN', error);
  }
};

/**
 * Obtiene las sucursales de una campaña
 */
const getCampaignBranches = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const branches = await campaignsService.getCampaignBranches(id);

    if (branches === null) {
      return handleHttpError(res, ERROR_CAMPAIGN_NOT_FOUND, 404);
    }

    res.status(200).json({
      ok: true,
      data: branches
    });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_CAMPAIGN_BRANCHES', error);
  }
};

/**
 * Agrega sucursales a una campaña
 */
const addCampaignBranches = async (req, res) => {
  try {
    // eslint-disable-next-line camelcase
    const { id, branch_ids } = matchedData(req);
    const branches = await campaignsService.addCampaignBranches(id, branch_ids);

    if (branches === null) {
      return handleHttpError(res, ERROR_CAMPAIGN_NOT_FOUND, 404);
    }

    res.status(201).json({
      ok: true,
      data: branches
    });
  } catch (error) {
    if (error.message === 'Una o más sucursales no existen') {
      return handleHttpError(res, error.message, 400);
    }
    handleCatchError(res, 'ERROR_ADD_CAMPAIGN_BRANCHES', error);
  }
};

/**
 * Remueve una sucursal de una campaña
 */
const removeCampaignBranch = async (req, res) => {
  try {
    // eslint-disable-next-line camelcase
    const { id, branch_id } = matchedData(req);
    const removed = await campaignsService.removeCampaignBranch(id, branch_id);

    if (!removed) {
      return handleHttpError(res, ERROR_BRANCH_NOT_IN_CAMPAIGN, 404);
    }

    res.status(200).json({
      ok: true,
      message: 'Sucursal removida de la campaña correctamente'
    });
  } catch (error) {
    handleCatchError(res, 'ERROR_REMOVE_CAMPAIGN_BRANCH', error);
  }
};

const getCampaignStats = async (req, res) => {
  try {
    const { id } = matchedData(req);
    const stats = await campaignsService.getCampaignStats(id);

    if (!stats) {
      return handleHttpError(res, ERROR_CAMPAIGN_NOT_FOUND, 404);
    }

    res.status(200).json({
      ok: true,
      data: stats
    });
  } catch (error) {
    handleCatchError(res, 'ERROR_GET_CAMPAIGN_STATS', error);
  }
};

module.exports = {
  getCampaigns,
  getActiveCampaigns,
  getSaleCampaignDiscounts,
  getCampaign,
  createCampaign,
  updateCampaign,
  activateCampaign,
  deactivateCampaign,
  deleteCampaign,
  getCampaignBranches,
  addCampaignBranches,
  removeCampaignBranch,
  getCampaignStats
};
