const { request, app, register, createAdmin, as } = require('./helpers');

async function createVehicle(admin) {
  const mfr = await as(admin).post('/api/catalog/manufacturers').send({ name: 'Test Motors', country: 'India' });
  expect(mfr.status).toBe(201);
  const vehicle = await as(admin).post('/api/catalog/vehicles').send({
    manufacturer: mfr.body.data._id,
    model: 'Testa',
    variant: 'V1',
    year: 2024,
    bodyType: 'SUV',
    fuelType: 'Petrol',
    transmission: 'Automatic',
    exShowroomPrice: 1500000,
    images: [{ url: 'https://example.com/car.jpg' }],
    isFeatured: true,
  });
  expect(vehicle.status).toBe(201);
  return { manufacturer: mfr.body.data, vehicle: vehicle.body.data };
}

describe('Catalog and wishlist', () => {
  it('admin creates manufacturer and vehicle; public can browse', async () => {
    const admin = await createAdmin();
    const { vehicle } = await createVehicle(admin);
    const list = await request(app).get('/api/catalog/vehicles');
    expect(list.status).toBe(200);
    expect(list.body.data.some((v) => v._id === vehicle._id)).toBe(true);
    expect(list.body.meta.total).toBeGreaterThanOrEqual(1);
  });

  it('filters, searches and sorts vehicles', async () => {
    const admin = await createAdmin();
    await createVehicle(admin);
    const search = await request(app).get('/api/catalog/vehicles?search=Testa');
    expect(search.body.data.length).toBe(1);
    const filter = await request(app).get('/api/catalog/vehicles?bodyType=SUV&minPrice=100000&maxPrice=2000000&sort=price_desc');
    expect(filter.body.data.length).toBe(1);
    const noMatch = await request(app).get('/api/catalog/vehicles?fuelType=Diesel');
    expect(noMatch.body.data.length).toBe(0);
  });

  it('admin can update and deactivate a vehicle', async () => {
    const admin = await createAdmin();
    const { vehicle } = await createVehicle(admin);
    const patched = await as(admin).patch(`/api/catalog/vehicles/${vehicle._id}`).send({ exShowroomPrice: 1600000 });
    expect(patched.status).toBe(200);
    expect(patched.body.data.exShowroomPrice).toBe(1600000);
    const off = await as(admin).delete(`/api/catalog/vehicles/${vehicle._id}`);
    expect(off.body.data.isActive).toBe(false);
    const publicList = await request(app).get('/api/catalog/vehicles');
    expect(publicList.body.data.some((v) => v._id === vehicle._id)).toBe(false);
  });

  it('buyer can add, check, list and remove wishlist items', async () => {
    const admin = await createAdmin();
    const { vehicle } = await createVehicle(admin);
    const buyer = await register('buyer');
    expect((await as(buyer).get('/api/wishlist')).body.data.items.length).toBe(0);

    const added = await as(buyer).post('/api/wishlist').send({ vehicle: vehicle._id });
    expect(added.status).toBe(201);
    const dup = await as(buyer).post('/api/wishlist').send({ vehicle: vehicle._id });
    expect(dup.status).toBe(200); // idempotent add

    const checked = await as(buyer).get(`/api/wishlist/check/${vehicle._id}`);
    expect(checked.body.data.saved).toBe(true);
    const listed = await as(buyer).get('/api/wishlist');
    expect(listed.body.data.items.length).toBe(1);
    expect(listed.body.data.items[0].vehicle.model).toBe('Testa');

    const removed = await as(buyer).delete(`/api/wishlist/${vehicle._id}`);
    expect(removed.status).toBe(200);
    expect((await as(buyer).get('/api/wishlist')).body.data.items.length).toBe(0);
  });
});
