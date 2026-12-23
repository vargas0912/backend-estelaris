const express = require('express');
const router = express.Router();
const { validationResult } = require('express-validator');
const authMiddleware = require('../middlewares/session');
const checkRol = require('../middlewares/rol');
const { ROLE } = require('../constants/roles');
const { CAMPAIGN } = require('../constants/modules');
const {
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
} = require('../controllers/campaigns');
const {
  createCampaignValidator,
  updateCampaignValidator,
  getCampaignValidator,
  getCampaignsValidator,
  getActiveCampaignsValidator,
  getSaleCampaignDiscountsValidator,
  addCampaignBranchesValidator,
  removeCampaignBranchValidator
} = require('../validators/campaigns');

// Middleware para manejar errores de validación
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      ok: false,
      errors: errors.array()
    });
  }
  next();
};

/**
 * @swagger
 * tags:
 *   name: Campaigns
 *   description: Gestión de campañas de ofertas temporales
 */

/**
 * @swagger
 * /campaigns:
 *   get:
 *     summary: Obtiene todas las campañas
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [active, upcoming, finished, inactive]
 *         description: Filtrar por estado de campaña
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *         description: Número de página
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 20
 *         description: Registros por página
 *     responses:
 *       200:
 *         description: Lista de campañas paginada
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 campaigns:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/campaigns'
 *                 pagination:
 *                   $ref: '#/components/schemas/pagination'
 *       401:
 *         description: No autorizado
 */
router.get(
  '/',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.VIEW_ALL),
  getCampaignsValidator,
  handleValidationErrors,
  getCampaigns
);

/**
 * @swagger
 * /campaigns/active:
 *   get:
 *     summary: Obtiene solo las campañas activas y vigentes
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *         description: Número de página
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 20
 *         description: Registros por página
 *     responses:
 *       200:
 *         description: Campañas activas paginadas
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 campaigns:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/campaigns'
 *                 pagination:
 *                   $ref: '#/components/schemas/pagination'
 *       401:
 *         description: No autorizado
 */
router.get(
  '/active',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.VIEW_ACTIVE),
  getActiveCampaignsValidator,
  handleValidationErrors,
  getActiveCampaigns
);

/**
 * @swagger
 * /campaigns/active/sale-discounts:
 *   get:
 *     summary: Descuentos de campaña vigentes para vender en una sucursal
 *     description: |
 *       Un registro por producto: la campaña de mayor prioridad que aplica a la sucursal,
 *       con el descuento propio de la sucursal cuando existe. Lo usa la pantalla de ventas,
 *       así que el precio no depende de los permisos de quien vende.
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: branch_id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Descuentos por producto
 *       401:
 *         description: No autorizado
 */
router.get(
  '/active/sale-discounts',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.VIEW_ACTIVE),
  getSaleCampaignDiscountsValidator,
  handleValidationErrors,
  getSaleCampaignDiscounts
);

/**
 * @swagger
 * /campaigns/{id}:
 *   get:
 *     summary: Obtiene una campaña por ID
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID de la campaña
 *     responses:
 *       200:
 *         description: Campaña obtenida correctamente
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/campaigns'
 *       404:
 *         description: Campaña no encontrada
 */
router.get(
  '/:id',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.VIEW_ALL),
  getCampaignValidator,
  handleValidationErrors,
  getCampaign
);

/**
 * @swagger
 * /campaigns:
 *   post:
 *     summary: Crea una nueva campaña
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - start_date
 *               - end_date
 *             properties:
 *               name:
 *                 type: string
 *               description:
 *                 type: string
 *               start_date:
 *                 type: string
 *                 format: date-time
 *               end_date:
 *                 type: string
 *                 format: date-time
 *               is_active:
 *                 type: boolean
 *               priority:
 *                 type: integer
 *     responses:
 *       201:
 *         description: Campaña creada correctamente
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/campaigns'
 *       400:
 *         description: Datos inválidos
 */
router.post(
  '/',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.ADD),
  createCampaignValidator,
  handleValidationErrors,
  createCampaign
);

/**
 * @swagger
 * /campaigns/{id}:
 *   put:
 *     summary: Actualiza una campaña
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Campaña actualizada correctamente
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/campaigns'
 *       404:
 *         description: Campaña no encontrada
 */
router.put(
  '/:id',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.UPDATE),
  updateCampaignValidator,
  handleValidationErrors,
  updateCampaign
);

/**
 * @swagger
 * /campaigns/{id}/activate:
 *   post:
 *     summary: Activa una campaña
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Campaña activada correctamente
 *       404:
 *         description: Campaña no encontrada
 */
router.post(
  '/:id/activate',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.ACTIVATE),
  getCampaignValidator,
  handleValidationErrors,
  activateCampaign
);

/**
 * @swagger
 * /campaigns/{id}/deactivate:
 *   post:
 *     summary: Desactiva una campaña
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Campaña desactivada correctamente
 *       404:
 *         description: Campaña no encontrada
 */
router.post(
  '/:id/deactivate',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.DEACTIVATE),
  getCampaignValidator,
  handleValidationErrors,
  deactivateCampaign
);

/**
 * @swagger
 * /campaigns/{id}:
 *   delete:
 *     summary: Elimina una campaña
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Campaña eliminada correctamente
 *       404:
 *         description: Campaña no encontrada
 */
router.delete(
  '/:id',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.DELETE),
  getCampaignValidator,
  handleValidationErrors,
  deleteCampaign
);

/**
 * @swagger
 * /campaigns/{id}/stats:
 *   get:
 *     summary: Obtiene estadísticas de ventas de una campaña
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID de la campaña
 *     responses:
 *       200:
 *         description: Estadísticas de la campaña
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 ok:
 *                   type: boolean
 *                 data:
 *                   $ref: '#/components/schemas/campaignStats'
 *       404:
 *         description: Campaña no encontrada
 *       500:
 *         description: Error interno
 */
router.get(
  '/:id/stats',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.VIEW_STATS),
  getCampaignValidator,
  handleValidationErrors,
  getCampaignStats
);

/**
 * @swagger
 * /campaigns/{id}/branches:
 *   get:
 *     summary: Obtiene las sucursales de una campaña
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Sucursales obtenidas correctamente
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/campaignBranches'
 *       404:
 *         description: Campaña no encontrada
 */
router.get(
  '/:id/branches',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.VIEW_BRANCHES),
  getCampaignValidator,
  handleValidationErrors,
  getCampaignBranches
);

/**
 * @swagger
 * /campaigns/{id}/branches:
 *   post:
 *     summary: Agrega sucursales a una campaña
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - branch_ids
 *             properties:
 *               branch_ids:
 *                 type: array
 *                 items:
 *                   type: integer
 *     responses:
 *       201:
 *         description: Sucursales agregadas correctamente
 *       404:
 *         description: Campaña no encontrada
 */
router.post(
  '/:id/branches',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.MANAGE_BRANCHES),
  addCampaignBranchesValidator,
  handleValidationErrors,
  addCampaignBranches
);

/**
 * @swagger
 * /campaigns/{id}/branches/{branch_id}:
 *   delete:
 *     summary: Remueve una sucursal de una campaña
 *     tags: [Campaigns]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *       - in: path
 *         name: branch_id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Sucursal removida correctamente
 *       404:
 *         description: Sucursal no encontrada en la campaña
 */
router.delete(
  '/:id/branches/:branch_id',
  authMiddleware,
  checkRol([ROLE.USER, ROLE.ADMIN], CAMPAIGN.MANAGE_BRANCHES),
  removeCampaignBranchValidator,
  handleValidationErrors,
  removeCampaignBranch
);

module.exports = router;
