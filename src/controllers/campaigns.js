const { matchedData } = require('express-validator');
const { handleHttpError } = require('../utils/handleErorr');
const { getPaginationParams } = require('../utils/pagination');
const campaignsService = require('../services/campaigns');
const { getCampaignDiscountsForBranch } = require('../services/salePricing');
const {
  ERROR_GET_CAMPAIGNS,
  ERROR_GET_CAMPAIGN,
  ERROR_CREATE_CAMPAIGN,
  ERROR_UPDATE_CAMPAIGN,
  ERROR_DELETE_CAMPAIGN,
  ERROR_ACTIVATE_CAMPAIGN,
  ERROR_DEACTIVATE_CAMPAIGN,
  ERROR_CAMPAIGN_NOT_FOUND,
  ERROR_GET_ACTIVE_CAMPAIGNS,
  ERROR_GET_CAMPAIGN_BRANCHES,
  ERROR_ADD_CAMPAIGN_BRANCHES,
  ERROR_REMOVE_CAMPAIGN_BRANCH,
  ERROR_BRANCH_NOT_IN_CAMPAIGN,
  ERROR_GET_CAMPAIGN_STATS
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
    handleHttpError(res, ERROR_GET_CAMPAIGNS, 500);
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
    handleHttpError(res, ERROR_GET_ACTIVE_CAMPAIGNS, 500);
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
    handleHttpError(res, ERROR_GET_ACTIVE_CAMPAIGNS, 500);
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
    handleHttpError(res, ERROR_GET_CAMPAIGN, 500);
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
    handleHttpError(res, ERROR_CREATE_CAMPAIGN, 500);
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
    handleHttpError(res, ERROR_UPDATE_CAMPAIGN, 500);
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
    handleHttpError(res, ERROR_ACTIVATE_CAMPAIGN, 500);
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
    handleHttpError(res, ERROR_DEACTIVATE_CAMPAIGN, 500);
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
    handleHttpError(res, ERROR_DELETE_CAMPAIGN, 500);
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
    handleHttpError(res, ERROR_GET_CAMPAIGN_BRANCHES, 500);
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
    handleHttpError(res, ERROR_ADD_CAMPAIGN_BRANCHES, 500);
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
    handleHttpError(res, ERROR_REMOVE_CAMPAIGN_BRANCH, 500);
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
    handleHttpError(res, ERROR_GET_CAMPAIGN_STATS, 500);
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
