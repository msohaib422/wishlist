const router = require('express').Router();
const ctrl = require('../controllers/catalog.controller');
const { protect, authorize, optionalAuth } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParam, createManufacturerSchema, updateManufacturerSchema, createVehicleSchema, updateVehicleSchema, vehicleQuerySchema, manufacturerQuerySchema } = require('../utils/validators');

router.get('/manufacturers', optionalAuth, validate(manufacturerQuerySchema, 'query'), ctrl.listManufacturers);
router.get('/vehicles', optionalAuth, validate(vehicleQuerySchema, 'query'), ctrl.listVehicles);
router.get('/vehicles/:id', optionalAuth, validate(idParam, 'params'), ctrl.getVehicle);

router.use(protect, authorize('admin'));
router.post('/manufacturers', validate(createManufacturerSchema), ctrl.createManufacturer);
router.patch('/manufacturers/:id', validate(idParam, 'params'), validate(updateManufacturerSchema), ctrl.updateManufacturer);
router.delete('/manufacturers/:id', validate(idParam, 'params'), ctrl.deleteManufacturer);
router.post('/vehicles', validate(createVehicleSchema), ctrl.createVehicle);
router.patch('/vehicles/:id', validate(idParam, 'params'), validate(updateVehicleSchema), ctrl.updateVehicle);
router.delete('/vehicles/:id', validate(idParam, 'params'), ctrl.deleteVehicle);

module.exports = router;
