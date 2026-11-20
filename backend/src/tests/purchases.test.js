const { register, createAdmin, as } = require('./helpers');
const Group = require('../models/Group');
const GroupMember = require('../models/GroupMember');
const Dealer = require('../models/Dealer');
const DealerOffer = require('../models/DealerOffer');
const Purchase = require('../models/Purchase');
const DealerBilling = require('../models/DealerBilling');

async function setup() {
  const admin = await createAdmin();
  const creator = await register('buyer');
  const d = await register('dealer');
  const dealer = await Dealer.findByIdAndUpdate(d.user.dealer._id, { verificationStatus: 'verified' }, { new: true });
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Purchase Motors' });
  const v = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'Purchaser',
    variant: 'Base',
    year: 2024,
    bodyType: 'Sedan',
    fuelType: 'Petrol',
    transmission: 'Manual',
    exShowroomPrice: 1000000,
  });
  const group = await Group.create({
    vehicle: v.body.data._id,
    createdBy: creator.user._id,
    title: 'Purchase test group',
    targetSize: 5,
    memberCount: 1,
    city: 'Mumbai',
    state: 'Maharashtra',
    joinDeadline: new Date(Date.now() + 7 * 86400000),
    status: 'deal_selected',
    purchaseDeadline: new Date(Date.now() + 7 * 86400000),
  });
  await GroupMember.create({ group: group._id, user: creator.user._id, role: 'creator', status: 'active' });
  const offer = await DealerOffer.create({
    group: group._id,
    dealer: dealer._id,
    pricePerUnit: 1000000,
    finalPrice: 950000,
    deliveryDays: 15,
    expiresAt: new Date(Date.now() + 5 * 86400000),
    status: 'selected',
  });
  group.selectedOffer = offer._id;
  await group.save();
  return { admin, creator, d, dealer, group, offer };
}

describe('Purchase and revenue engine', () => {
  it('runs the full purchase lifecycle, billing and group completion', async () => {
    const { admin, creator, d, group, offer } = await setup();
    const init = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    expect(init.status).toBe(201);
    expect(init.body.data.purchase.status).toBe('pending_dealer_confirmation');
    const purchaseId = init.body.data.purchase._id;

    const dup = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    expect(dup.status).toBe(409);

    const confirm = await as(d).patch(`/api/purchases/${purchaseId}/confirm`).send({ note: 'Confirmed' });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.purchase.status).toBe('confirmed');

    const evidence = await as(creator)
      .post(`/api/purchases/${purchaseId}/evidence`)
      .field('note', 'Booking receipt')
      .attach('file', Buffer.from('fake-image'), { filename: 'receipt.png', contentType: 'image/png' });
    expect(evidence.status).toBe(201);
    expect(evidence.body.data.purchase.status).toBe('evidence_submitted');

    const verify = await as(admin).patch(`/api/purchases/${purchaseId}/verification`).send({ status: 'verified', note: 'Looks good' });
    expect(verify.status).toBe(200);
    expect(verify.body.data.purchase.status).toBe('verified');

    const bill = await DealerBilling.findOne({ purchase: purchaseId });
    expect(bill).toBeTruthy();
    expect(bill.saleAmount).toBe(950000);
    expect(bill.successFee).toBe(47500); // 5% default
    expect(bill.status).toBe('pending');

    const g = await Group.findById(group._id);
    expect(g.status).toBe('completed');
  });

  it('only allows the selected offer and blocks non-members', async () => {
    const { creator, group, offer } = await setup();
    const outsider = await register('buyer');
    const notMember = await as(outsider).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    expect(notMember.status).toBe(403);

    const otherDealerUser = await register('dealer');
    const otherDealer = await Dealer.findById(otherDealerUser.user.dealer._id);
    const otherOffer = await DealerOffer.create({
      group: group._id,
      dealer: otherDealer._id,
      pricePerUnit: 1000000,
      finalPrice: 900000,
      deliveryDays: 10,
      expiresAt: new Date(Date.now() + 86400000),
    });
    const wrongOffer = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(otherOffer._id) });
    expect(wrongOffer.status).toBe(400);
  });

  it('supports buyer cancellation before verification', async () => {
    const { creator, group, offer } = await setup();
    const init = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    const id = init.body.data.purchase._id;
    const cancelled = await as(creator).post(`/api/purchases/${id}/cancel`).send({ reason: 'Changed my mind' });
    expect(cancelled.status).toBe(200);
    expect((await Purchase.findById(id)).status).toBe('cancelled');
  });

  it('dealer billing is generated exactly once (idempotent)', async () => {
    const { admin, creator, d, group, offer } = await setup();
    const init = await as(creator).post(`/api/purchases/groups/${group._id}`).send({ offer: String(offer._id) });
    const id = init.body.data.purchase._id;
    await as(d).patch(`/api/purchases/${id}/confirm`).send({});
    await as(admin).patch(`/api/purchases/${id}/verification`).send({ status: 'verified' });
    await as(admin).patch(`/api/purchases/${id}/verification`).send({ status: 'verified' });
    expect(await DealerBilling.countDocuments({ purchase: id })).toBe(1);
  });
});
