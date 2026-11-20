const router = require('express').Router();
const ctrl = require('../controllers/vote.controller');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { groupIdParam, voteSchema } = require('../utils/validators');

router.use(protect);
router.post('/:groupId', validate(groupIdParam, 'params'), validate(voteSchema), ctrl.cast);
router.get('/:groupId/progress', validate(groupIdParam, 'params'), ctrl.getProgress);
router.get('/:groupId/mine', validate(groupIdParam, 'params'), ctrl.myVote);
router.get('/:groupId/eligible', validate(groupIdParam, 'params'), ctrl.eligibleVoters);

module.exports = router;
