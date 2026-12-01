import request from "supertest";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { prisma } from "@ecommerce/database";
import { app } from "../app";

// India Post gives out no pincodes in this range.
let next = 990000 + (Date.now() % 9000);
const used: string[] = [];
const pin = () => {
  const p = String(next++);
  used.push(p);
  return p;
};
const place = async (p: string) => (await request(app).get(`/api/storefront/pincode/${p}/place`)).body.data;
const office = (District: string, State: string, DeliveryStatus = "Delivery") => ({ Name: "X", District, State, DeliveryStatus, Description: null });
function indiaPost(answer: unknown, status = 200) {
  const mock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify(answer), { status }));
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  await prisma.pincodePlace.deleteMany({ where: { pincode: { in: used } } });
  await prisma.$disconnect();
});

it("finds city and state, asks once and sends nothing but the pincode", async () => {
  const p = pin();
  const mock = indiaPost([{ Status: "Success", PostOffice: [office("Thane", "Maharashtra", "Non-Delivery"), office("Mumbai", "Maharashtra"), office("Mumbai", "Maharashtra"), office("Raigad", "Maharashtra")] }]);
  const [a, b] = await Promise.all([place(p), place(p)]);
  expect(a).toEqual({ found: true, place: { city: "Mumbai", state: "Maharashtra" } });
  expect(b).toEqual(a);
  expect(await place(p)).toEqual(a);
  expect(mock).toHaveBeenCalledTimes(1);
  expect(mock.mock.calls[0][0]).toBe(`https://api.postalpincode.in/pincode/${p}`);
  expect(Object.keys(mock.mock.calls[0][1] as object)).toEqual(["signal"]);
});

it("says when a pincode does not exist, and remembers it", async () => {
  const p = pin();
  const mock = indiaPost([{ Status: "Error", Message: "No records found", PostOffice: null }]);
  expect(await place(p)).toEqual({ found: false, place: null });
  await place(p);
  expect(mock).toHaveBeenCalledTimes(1);
});

it("answers without a place when India Post fails or sends something odd", async () => {
  for (const [answer, status] of [["down", 503], [{ nope: 1 }, 200], [[], 200], [[{ Status: "Success", PostOffice: [office("x".repeat(80), "Goa")] }], 200]] as const) {
    const p = pin();
    indiaPost(answer, status);
    expect(await place(p)).toEqual({ found: null, place: null });
    expect(await prisma.pincodePlace.count({ where: { pincode: p } })).toBe(0);
  }
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("network"))));
  expect(await place(pin())).toEqual({ found: null, place: null });
});

it("refuses anything but a pincode without asking", async () => {
  const mock = indiaPost([]);
  for (const bad of ["12", "012345", "40007a", "4000780"]) expect((await request(app).get(`/api/storefront/pincode/${bad}/place`)).status).toBe(400);
  expect(mock).not.toHaveBeenCalled();
});
