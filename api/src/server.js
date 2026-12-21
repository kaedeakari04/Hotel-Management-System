import crypto from "node:crypto";
import express from "express";
import multer from "multer";
import { createClient } from "@supabase/supabase-js";

const requiredEnv = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY"
];

for (const name of requiredEnv) {
  if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}

const app = express();
const port = Number(process.env.PORT || 3000);
const supabaseUrl = process.env.SUPABASE_URL;
const publicSupabase = createClient(supabaseUrl, process.env.SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const adminSupabase = createClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const bucket = process.env.GUEST_DOCUMENT_BUCKET || "guest-documents";
const maxUploadBytes = Number(process.env.MAX_UPLOAD_BYTES || 5 * 1024 * 1024);
const paymongoBase = (
  process.env.PAYMONGO_API_BASE ||
  "https://api.paymongo.com/v1"
).replace(/\/$/, "");
const paymongoMethods = (process.env.PAYMONGO_METHODS || "card,gcash,paymaya,qrph")
  .split(",").map((value) => value.trim()).filter(Boolean);

class HttpError extends Error {
  constructor(status, code, message, fields = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

const fail = (field, message) => ({ [field]: message });
const clean = (value, limit = 500) =>
  typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
const searchTerm = (value) => clean(value, 100).replace(/[%,._()\\*]/g, "");
const validISODate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
};
const todayISO = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
};
const idempotencyKey = (req) => clean(req.get("Idempotency-Key"), 128);
const throwIfError = (error) => {
  if (!error) return;
  if (error.message === "idempotency_key_conflict") throw new HttpError(409, "idempotency_key_conflict", "This idempotency key was already used for a different request.");
  if (error.message === "late_checkout_fee_required") throw new HttpError(409, "late_checkout_fee_required", "Checkout after noon requires a late-fee payment, which is not yet available in API mode.");
  if (error.message === "past_checkout_admin_required") throw new HttpError(409, "past_checkout_admin_required", "Checkout after 6 PM or after the scheduled date requires manager review.");
  if (error.code === "23505") throw new HttpError(409, "duplicate", "A record with these details already exists.");
  if (error.code === "23P01") throw new HttpError(409, "room_conflict", "This room is no longer available for the selected dates.");
  if (error.code === "23503") throw new HttpError(404, "related_record_not_found", "A referenced record does not exist.");
  if (["22023", "23514", "22P02"].includes(error.code)) {
    throw new HttpError(422, error.message || "validation_error", "The requested operation violates a data rule.");
  }
  if (error.code === "02000") throw new HttpError(404, "not_found", "The requested record was not found.");
  throw new HttpError(500, "database_error", "The request could not be completed.");
};

function validateGuest(raw) {
  const fields = {};
  const guest = {
    namePrefix: clean(raw.namePrefix, 20) || null,
    firstName: clean(raw.firstName, 50),
    middleName: clean(raw.middleName, 50) || null,
    lastName: clean(raw.lastName, 50),
    nameSuffix: clean(raw.nameSuffix, 20) || null,
    gender: clean(raw.gender, 20),
    birthDate: clean(raw.birthDate, 10),
    nationality: clean(raw.nationality, 80),
    guestEmail: clean(raw.guestEmail, 254).toLowerCase(),
    countryCode: clean(raw.countryCode, 6),
    phoneNumber: clean(raw.phoneNumber, 20).replace(/[\s().-]/g, ""),
    phone: clean(raw.phone, 20).replace(/[\s().-]/g, ""),
    country: clean(raw.country, 100),
    countryCodeISO: clean(raw.countryCodeISO, 2).toUpperCase(),
    province: clean(raw.province, 100),
    city: clean(raw.city, 100),
    zip: clean(raw.zip, 12),
    street: clean(raw.street, 100),
    idType: clean(raw.idType, 80),
    idNumber: clean(raw.idNumber, 25).toUpperCase(),
    idExpiry: raw.idExpiry ? clean(raw.idExpiry, 10) : null,
    notes: clean(raw.notes, 500),
  };
  const nameRule = /^\p{L}[\p{L}\p{M} .'-]{0,49}$/u;
  if (!nameRule.test(guest.firstName)) fields.firstName = "Enter a valid first name.";
  if (guest.middleName && !nameRule.test(guest.middleName)) fields.middleName = "Enter a valid middle name.";
  if (!nameRule.test(guest.lastName)) fields.lastName = "Enter a valid last name.";
  if (!["Male", "Female", "Other"].includes(guest.gender)) fields.gender = "Choose a valid gender.";
  if (!validISODate(guest.birthDate)) fields.birthDate = "Birth date must be a valid ISO date.";
  else {
    const birth = new Date(`${guest.birthDate}T00:00:00.000Z`);
    const [year, month, day] = todayISO().split("-").map(Number);
    let age = year - birth.getUTCFullYear();
    if (month - 1 < birth.getUTCMonth() ||
      (month - 1 === birth.getUTCMonth() && day < birth.getUTCDate())) age--;
    if (age < 18 || age > 120) fields.birthDate = "The primary guest must be 18–120 years old.";
  }
  if (!guest.nationality) fields.nationality = "Nationality is required.";
  if (!/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,63}$/.test(guest.guestEmail)) fields.guestEmail = "Enter a valid email address.";
  if (!/^\+\d{1,4}$/.test(guest.countryCode) || !/^\d{4,14}$/.test(guest.phoneNumber)) fields.phoneNumber = "Enter a valid international phone number.";
  const fullPhone = `${guest.countryCode}${guest.phoneNumber}`;
  if (fullPhone.replace(/\D/g, "").length > 15) fields.phoneNumber = "International numbers may not exceed 15 digits.";
  guest.phone = fullPhone;
  if (!guest.countryCodeISO || !guest.country) fields.country = "Select a country.";
  if (!guest.province || !guest.city) fields.city = "Province/state and city are required.";
  if (guest.countryCodeISO === "PH" ? !/^\d{4}$/.test(guest.zip) : !/^[A-Za-z0-9][A-Za-z0-9 -]{1,11}$/.test(guest.zip)) fields.zip = "Enter a valid postal code.";
  if (guest.street.length < 3) fields.street = "Enter a street address.";
  if (!["Passport", "Driver's License", "PhilSys National ID", "UMID", "SSS ID", "PRC ID", "Postal ID", "Voter's ID", "Senior Citizen ID", "PWD ID", "Student ID", "Other Government-Issued ID"].includes(guest.idType)) fields.idType = "Choose a supported ID type.";
  if (!/^[A-Z0-9-]{5,25}$/.test(guest.idNumber)) fields.idNumber = "Use 5–25 letters, numbers, or hyphens.";
  if (guest.idExpiry && (!validISODate(guest.idExpiry) || guest.idExpiry <= todayISO())) fields.idExpiry = "Expiration date must be a valid future date.";
  if (Object.keys(fields).length) throw new HttpError(422, "validation_error", "Guest validation failed.", fields);
  return guest;
}

function validateReservation(raw) {
  const fields = {};
  const data = {
    guestId: clean(raw.guestId, 64),
    roomId: clean(raw.roomId, 64),
    roomType: clean(raw.roomType, 40),
    room: Number(raw.room),
    checkIn: clean(raw.checkIn, 10),
    checkOut: clean(raw.checkOut, 10),
    adults: Number(raw.adults),
    childrenUnder6: Number(raw.childrenUnder6 || 0),
    childrenOver6: Number(raw.childrenOver6 || 0),
    extraGuests: Number(raw.extraGuests || 0),
    plan: clean(raw.plan, 40),
    services: raw.services && typeof raw.services === "object" && !Array.isArray(raw.services) ? raw.services : {},
    idempotencyKey: clean(raw.idempotencyKey, 128),
  };
  if (!data.guestId) fields.guestId = "Select a registered guest.";
  if (!Number.isInteger(data.room) || data.room < 100 || data.room > 9999) fields.room = "Choose a room.";
  if (!validISODate(data.checkIn) || data.checkIn < todayISO()) fields.checkIn = "Choose a valid current or future check-in date.";
  if (!validISODate(data.checkOut) || !validISODate(data.checkIn) || data.checkOut <= data.checkIn) fields.checkOut = "Check-out must be after check-in.";
  if (validISODate(data.checkIn) && validISODate(data.checkOut)) {
    const nights = (Date.parse(`${data.checkOut}T00:00:00Z`) - Date.parse(`${data.checkIn}T00:00:00Z`)) / 86400000;
    if (nights > 30) fields.checkOut = "Stay may not exceed 30 nights.";
  }
  for (const [field, amount] of Object.entries({
    adults: data.adults,
    childrenUnder6: data.childrenUnder6,
    childrenOver6: data.childrenOver6,
    extraGuests: data.extraGuests,
  })) if (!Number.isInteger(amount) || amount < (field === "adults" ? 1 : 0) || amount > 12) fields[field] = "Enter a whole number in the allowed range.";
  if (data.adults + data.childrenUnder6 + data.childrenOver6 + data.extraGuests > 12) fields.adults = "Total guests may not exceed 12.";
  if (!["Tonight's Special", "Dream Vacation", "Web rate"].includes(data.plan)) fields.plan = "Choose a valid rate plan.";
  if (!data.idempotencyKey) fields.idempotencyKey = "Idempotency-Key is required.";
  if (Object.keys(fields).length) throw new HttpError(422, "validation_error", "Reservation validation failed.", fields);
  return data;
}

function bearerToken(req) {
  const header = req.get("Authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw new HttpError(401, "unauthorized", "Sign in is required.");
  return match[1];
}

async function authenticate(req, _res, next) {
  try {
    const token = bearerToken(req);

    const { data, error } =
      await publicSupabase.auth.getUser(token);

    if (error || !data.user) {
      throw new HttpError(
        401,
        "unauthorized",
        "Session is invalid or expired."
      );
    }

    const { data: staff, error: staffError } =
      await adminSupabase
        .from("users")
        .select(`
          user_id,
          auth_user_id,
          email,
          account_status,
          role_id,
          roles (
            role_name
          )
        `)
        .eq("auth_user_id", data.user.id)
        .maybeSingle();

    throwIfError(staffError);

    if (!staff || staff.account_status?.toLowerCase() !== "active") {
      throw new HttpError(
        403,
        "staff_not_provisioned",
        "Your staff account is inactive or not provisioned."
      );
    }

    req.staff = {
      id: staff.user_id,
      authUserId: data.user.id,
      email: staff.email,
      roleId: staff.role_id,
      role: staff.roles?.role_name
    };

    next();

  } catch (error) {
    next(error);
  }
}

const asyncRoute = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res)).catch(next);
const idempotencyRequired = (req, _res, next) => {
  if (!idempotencyKey(req)) return next(new HttpError(400, "idempotency_required", "Idempotency-Key header is required."));
  next();
};

function validateIdDocument(file, field) {
  if (!file) return;
  const signatures = {
    "image/jpeg": file.buffer.length > 2 && file.buffer[0] === 0xff && file.buffer[1] === 0xd8,
    "image/png": file.buffer.length > 8 && file.buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  };
  if (!signatures[file.mimetype]) throw new HttpError(422, "invalid_image", "Only valid JPEG or PNG images are accepted.", { [field]: "Invalid file content." });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes, files: 2, fields: 1, parts: 3 },
  fileFilter(_req, file, callback) {
    if (!["image/jpeg", "image/png"].includes(file.mimetype)) {
      return callback(new HttpError(422, "invalid_image", "Only JPEG and PNG images are accepted."));
    }
    callback(null, true);
  },
});

function mapReservation(row) {
  if (row?.bookingReference && row?.id) return row; // Phase 3 RPC returns normalized JSON
  const total = Number(row.total_amount ?? 0);
  return {
    id: row.reservation_id,
    bookingReference: row.booking_reference,
    guestId: row.guest_id,
    guest: row.guest?.full_name || [row.guest?.first_name, row.guest?.last_name].filter(Boolean).join(' '),
    type: row.room?.room_type?.type_name ?? null,
    room: row.room?.room_number ?? null,
    arrive: row.check_in_date,
    depart: row.check_out_date,
    checkIn: row.check_in_date,
    checkOut: row.check_out_date,
    status: row.booking_status,
    total,
    totalCents: Math.round(total * 100),
    paid: false // Payment status must be computed from bills/payments in a later phase.
  };
}


app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Cache-Control", "no-store");
  const origin = req.get("Origin");
  if (origin && process.env.APP_ORIGIN && origin === process.env.APP_ORIGIN) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key, X-CSRF-Token");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.post(
  "/api/v1/webhooks/paymongo",
  express.raw({ type: "application/json", limit: "1mb" }),
  asyncRoute(async (req, res) => {

    const secret = process.env.PAYMONGO_WEBHOOK_SECRET;

    if (!secret) {
      throw new HttpError(
        503,
        "webhook_not_configured",
        "PayMongo webhook is not configured."
      );
    }

    // Verify webhook signature
    const signature = req.get("PayMongo-Signature") || "";

    const values = Object.fromEntries(
      signature.split(",").map(part =>
        part.trim().split("=", 2)
      )
    );

    const timestamp = values.t;
    const testSignature = values.te;

    if (
      !timestamp ||
      !testSignature ||
      !Buffer.isBuffer(req.body)
    ) {
      throw new HttpError(
        400,
        "invalid_signature",
        "Invalid PayMongo signature header."
      );
    }

    const timestampSeconds = Number(timestamp);

    if (
      !Number.isInteger(timestampSeconds) ||
      Math.abs(Date.now() / 1000 - timestampSeconds) > 300
    ) {
      throw new HttpError(
        400,
        "stale_signature",
        "PayMongo webhook signature is outside the allowed time window."
      );
    }

    const signedPayload = Buffer.concat([
      Buffer.from(`${timestamp}.`),
      req.body
    ]);

    const expected = crypto
      .createHmac("sha256", secret)
      .update(signedPayload)
      .digest("hex");

    if (!/^[a-f0-9]{64}$/i.test(testSignature)) {
      throw new HttpError(
        400,
        "invalid_signature",
        "Invalid PayMongo signature."
      );
    }

    const provided = Buffer.from(testSignature, "hex");
    const calculated = Buffer.from(expected, "hex");

    if (
      provided.length !== calculated.length ||
      !crypto.timingSafeEqual(provided, calculated)
    ) {
      throw new HttpError(
        400,
        "invalid_signature",
        "PayMongo signature verification failed."
      );
    }

    // Parse webhook event
    let event;

    try {
      event = JSON.parse(req.body.toString("utf8"));
    } catch {
      throw new HttpError(
        400,
        "invalid_event",
        "Invalid PayMongo webhook JSON."
      );
    }

    const eventId = event?.data?.id;
    const eventType = event?.data?.attributes?.type;
    const checkoutId = event?.data?.attributes?.data?.id;

    if (!eventId) {
      throw new HttpError(
        400,
        "invalid_event",
        "PayMongo event is missing its ID."
      );
    }

    // Only settle confirmed checkout payments
    if (eventType !== "checkout_session.payment.paid") {
      return res.status(200).json({
        received: true,
        ignored: true
      });
    }

    if (!checkoutId) {
      throw new HttpError(
        422,
        "invalid_checkout",
        "PayMongo checkout ID is missing."
      );
    }

    // Retrieve stored checkout
    const { data: checkout, error: checkoutError } =
      await adminSupabase
        .from("paymongo_checkouts")
        .select("*")
        .eq("checkout_id", checkoutId)
        .maybeSingle();

    throwIfError(checkoutError);

    if (!checkout) {
      throw new HttpError(
        404,
        "checkout_not_found",
        "PayMongo checkout was not found."
      );
    }

    // Service-only integration for this phase
    if (checkout.service_only !== true) {
      throw new HttpError(
        409,
        "booking_settlement_not_ready",
        "Booking PayMongo settlement is not enabled."
      );
    }

    // Verify payment directly with PayMongo
    const secretKey = process.env.PAYMONGO_SECRET_KEY;

    if (!secretKey?.startsWith("sk_test_")) {
      throw new HttpError(
        503,
        "paymongo_test_key_required",
        "PayMongo test mode is not configured."
      );
    }

    const providerResponse = await fetch(
      `${paymongoBase}/checkout_sessions/${encodeURIComponent(checkoutId)}`,
      {
        headers: {
          Authorization:
            `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
          Accept: "application/json"
        }
      }
    );

    const checkoutResult = await providerResponse
      .json()
      .catch(() => null);

    if (!providerResponse.ok) {
      throw new HttpError(
        502,
        "paymongo_status_failed",
        "Unable to verify PayMongo checkout status."
      );
    }

    const providerCheckout = checkoutResult?.data;
const attributes = providerCheckout?.attributes;

console.log("[PAYMONGO VERIFICATION]", {
  checkoutId: providerCheckout?.id,
  checkoutStatus: attributes?.status,
  livemode: attributes?.livemode,
  paymentCount: Array.isArray(attributes?.payments)
    ? attributes.payments.length
    : 0,
  payments: Array.isArray(attributes?.payments)
    ? attributes.payments.map(payment => ({
        id: payment?.id,
        status: payment?.attributes?.status,
        amount: payment?.attributes?.amount,
        currency: payment?.attributes?.currency
      }))
    : []
});

    if (providerCheckout?.id !== checkoutId) {
      throw new HttpError(
        409,
        "checkout_mismatch",
        "PayMongo checkout ID does not match."
      );
    }

    if (attributes?.livemode !== false) {
      throw new HttpError(
        409,
        "invalid_payment_mode",
        "Expected a PayMongo test payment."
      );
    }

    // Find a confirmed paid payment
    const paidPayment = (attributes?.payments || []).find(
      payment =>
        payment?.attributes?.status === "paid"
    );

    if (!paidPayment?.id) {
      throw new HttpError(
        409,
        "payment_not_paid",
        "PayMongo has not confirmed this payment."
      );
    }

    const providerAmount = Number(
      paidPayment.attributes.amount
    );

    if (
      !Number.isSafeInteger(providerAmount) ||
      providerAmount !== Number(checkout.amount_cents)
    ) {
      throw new HttpError(
        409,
        "payment_amount_mismatch",
        "PayMongo payment amount does not match the hotel checkout."
      );
    }

    if (paidPayment.attributes.currency !== "PHP") {
      throw new HttpError(
        409,
        "currency_mismatch",
        "PayMongo payment currency does not match."
      );
    }

    // Atomically settle payment in Supabase
    const { data: result, error: settlementError } =
      await adminSupabase.rpc("complete_paymongo_payment", {
        p_checkout_id: checkoutId,
        p_payment_id: paidPayment.id,
        p_event_id: eventId,
        p_payload: event
      });

    if (settlementError) {
      console.error("[PAYMONGO SETTLEMENT ERROR]", {
        code: settlementError.code,
        message: settlementError.message,
        details: settlementError.details,
        hint: settlementError.hint
      });
    }

    throwIfError(settlementError);

    console.log("[PAYMONGO PAYMENT]", result);

    return res.status(200).json({
      received: true
    });

  })
);

app.use(express.json({ limit: "1mb", type: "application/json" }));
app.get("/health", (_req, res) => res.json({ ok: true, service: "oakhaven-hms-api" }));

const authAttempts = new Map();
app.use("/api/v1/auth/session", (req, _res, next) => {
  const key = req.ip || "unknown";
  const now = Date.now();
  const window = authAttempts.get(key);
  if (window && now - window.start < 60000 && window.count >= 12) {
    return next(new HttpError(429, "rate_limited", "Too many sign-in requests. Try again shortly."));
  }
  if (!window || now - window.start >= 60000) authAttempts.set(key, { start: now, count: 1 });
  else window.count++;
  next();
});

app.post("/api/v1/auth/session", asyncRoute(async (req, res) => {
  const email = clean(req.body?.email, 254).toLowerCase();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,63}$/.test(email) || password.length < 1 || password.length > 256) {
    throw new HttpError(422, "validation_error", "Enter a valid email and password.", { email: "Enter a valid email address." });
  }
  const { data, error } = await publicSupabase.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new HttpError(401, "invalid_credentials", "Email or password is incorrect.");
  const { data: profile, error: profileError } =
  await adminSupabase
    .from("users")
    .select(`
      user_id,
      account_status,
      roles (
        role_name
      )
    `)
    .eq("auth_user_id", data.user.id)
    .maybeSingle();

if (profileError) {
  console.error("Staff login database error:", {
    code: profileError.code,
    message: profileError.message,
    details: profileError.details,
    hint: profileError.hint
  });

  throwIfError(profileError);
}

if (!profile || profile.account_status?.toLowerCase() !== "active") {
  throw new HttpError(
    403,
    "staff_not_provisioned",
    "Your staff account is inactive or not provisioned."
  );
}
  res.json({
  accessToken: data.session.access_token,
  refreshToken: data.session.refresh_token,
  expiresAt: data.session.expires_at,
  role: profile.roles?.role_name,
  user: {
    id: profile.user_id,
    authUserId: data.user.id,
    email: data.user.email
  }
});

}));

app.post("/api/v1/auth/refresh", asyncRoute(async (req, res) => {
  const refreshToken = clean(req.body?.refreshToken, 4096);
  if (!refreshToken) throw new HttpError(422, "validation_error", "Refresh token is required.");
  const { data, error } = await publicSupabase.auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session) throw new HttpError(401, "session_expired", "Please sign in again.");
  res.json({
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresAt: data.session.expires_at,
  });
}));

app.use("/api/v1", authenticate);

app.get("/api/v1/reference/countries", asyncRoute(async (_req, res) => {
  const { data, error } = await adminSupabase.from("reference_countries")
    .select("code,name,calling_code,nationality").order("name");
  throwIfError(error);
  res.json({ countries: (data || []).map((row) => ({
    code: row.code, name: row.name, callingCode: row.calling_code, nationality: row.nationality,
  })) });
}));

app.get("/api/v1/reference/nationalities", asyncRoute(async (_req, res) => {
  const { data, error } = await adminSupabase.from("reference_nationalities")
    .select("name").order("name");
  throwIfError(error);
  res.json({ nationalities: (data || []).map((row) => row.name) });
}));

app.get("/api/v1/reference/countries/:countryCode/regions", asyncRoute(async (req, res) => {
  const { data, error } = await adminSupabase.from("reference_regions")
    .select("id,name").eq("country_code", req.params.countryCode.toUpperCase()).order("name");
  throwIfError(error);
  res.json({ regions: data || [] });
}));
app.get("/api/v1/reference/regions/:regionId/cities", asyncRoute(async (req, res) => {
  const { data, error } = await adminSupabase.from("reference_cities")
    .select("id,name").eq("region_id", req.params.regionId).order("name").limit(1000);
  throwIfError(error);
  res.json({ cities: data || [] });
}));
app.get("/api/v1/reference/cities/:cityId/postal-codes", asyncRoute(async (req, res) => {
  const { data, error } = await adminSupabase.from("reference_postal_codes")
    .select("code").eq("city_id", req.params.cityId).order("code");
  throwIfError(error);
  res.json({ postalCodes: data || [] });
}));

app.get("/api/v1/guests", asyncRoute(async (req, res) => {
  const query = searchTerm(req.query.q);

  let request = adminSupabase
    .from("guests")
    .select(
      "guest_id,guest_code,full_name,first_name,middle_name,last_name,email,contact_number,birth_date,nationality,created_at"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (query) {
    request = request.or(
      `first_name.ilike.%${query}%,last_name.ilike.%${query}%,email.ilike.%${query}%,contact_number.ilike.%${query}%`
    );
  }

  const { data, error } = await request;

if (error) {
  console.error("Guest Listing Database Error:", {
    code: error.code,
    message: error.message,
    details: error.details,
    hint: error.hint
  });

  throwIfError(error);
}

res.json({ guests: data || [] });
}));

app.post("/api/v1/guests", idempotencyRequired, upload.fields([
  { name: "frontId", maxCount: 1 },
  { name: "backId", maxCount: 1 },
]), asyncRoute(async (req, res) => {
  let raw;
  try { raw = JSON.parse(req.body?.guest || "{}"); }
  catch { throw new HttpError(400, "invalid_json", "Guest payload must be valid JSON."); }
  const guest = validateGuest(raw);
  const front = req.files?.frontId?.[0];
  const back = req.files?.backId?.[0];
  if (!front) throw new HttpError(422, "validation_error", "Front of ID is required.", { frontImage: "Upload the front of the ID." });
  validateIdDocument(front, "frontId");
  validateIdDocument(back, "backId");
  const key = idempotencyKey(req);
  const requestHash = crypto.createHash("sha256")
    .update(JSON.stringify(guest))
    .update(front.buffer)
    .update(back?.buffer || Buffer.alloc(0))
    .digest("hex");
  const { data: prior, error: priorError } = await adminSupabase.from("api_idempotency")
    .select("entity_type,request_hash,response").eq("idempotency_key", key).maybeSingle();
  throwIfError(priorError);
  if (prior) {
    if (prior.entity_type !== "guest" || prior.request_hash !== requestHash) {
      throw new HttpError(409, "idempotency_key_conflict", "This idempotency key was already used for a different request.");
    }
    return res.json({ guest: prior.response });
  }
  const docPath = crypto.randomUUID();
  const uploaded = [];
  try {
    const stored = {};
    for (const [side, file] of [["front", front], ["back", back]]) {
      if (!file) continue;
      const ext = file.mimetype === "image/png" ? "png" : "jpg";
      const path = `${docPath}-${side}.${ext}`;
      const result = await adminSupabase.storage.from(bucket).upload(path, file.buffer, {
        contentType: file.mimetype, upsert: false,
      });
      if (result.error) throw new HttpError(500, "document_upload_failed", "ID document could not be stored securely.");
      uploaded.push(path);
      stored[side] = { path, mime: file.mimetype, size: file.size };
    }
    const { data, error } = await adminSupabase.rpc("create_guest", {
      p_guest: guest,
      p_idempotency_key: key,
      p_request_hash: requestHash,
      p_actor_id: req.staff.id,
      p_front_path: stored.front.path,
      p_front_mime: stored.front.mime,
      p_front_size: stored.front.size,
      p_back_path: stored.back?.path || null,
      p_back_mime: stored.back?.mime || null,
      p_back_size: stored.back?.size || null,
    });
    throwIfError(error);
    if (data.replayed && uploaded.length) {
      const { error: cleanupError } = await adminSupabase.storage.from(bucket).remove(uploaded);
      if (cleanupError) console.error("Could not remove duplicate guest upload", cleanupError);
    }
    return res.status(data.replayed ? 200 : 201).json({ guest: data.guest });
  } catch (error) {
    if (uploaded.length) {
      const { error: cleanupError } = await adminSupabase.storage.from(bucket).remove(uploaded);
      if (cleanupError) console.error("Could not clean up incomplete guest upload", cleanupError);
    }
    throw error;
  }
}));

// ==========================================
// PHASE 5.4 - GET ALL HOTEL ROOMS
// ==========================================

app.get("/api/v1/rooms", asyncRoute(async (req, res) => {

  const { data, error } = await adminSupabase
    .from("rooms")
    .select(`
      room_id,
      room_number,
      room_status,
      room_types (
        type_name
      )
    `)
    .order("room_number", { ascending: true });

  if (error) {
    console.error("ROOM INVENTORY ERROR:", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint
    });

    throwIfError(error);
  }

  const rooms = (data || []).map(room => ({
    roomId: room.room_id,
    roomNumber: room.room_number,
    roomStatus: room.room_status,
    roomType: room.room_types?.type_name || "Unknown"
  }));

  res.json({
    rooms,
    total: rooms.length
  });

}));

app.get("/api/v1/rooms/availability", asyncRoute(async (req, res) => {
  const checkIn = clean(req.query.checkIn, 10);
  const checkOut = clean(req.query.checkOut, 10);
  if (!validISODate(checkIn) || !validISODate(checkOut) || checkIn >= checkOut) {
    throw new HttpError(422, "validation_error", "Valid check-in and check-out ISO dates are required.");
  }
  const { data, error } = await adminSupabase.rpc("room_availability", {
    p_check_in: checkIn, p_check_out: checkOut,
  });
  throwIfError(error);
  res.json({ rooms: data || [] });
}));

app.get('/api/v1/reservations', asyncRoute(async (req, res) => {
  const status = clean(req.query.status, 30);
  const search = searchTerm(req.query.q);
  let query = adminSupabase.from('reservations')
    .select('*,guest:guests(full_name,first_name,last_name),room:rooms(room_number,room_type:room_types(type_name))')
    .order('check_in_date').limit(500);
  if (status) query = query.eq('booking_status', status);
  if (search) query = query.ilike('booking_reference', `%${search}%`);
  const { data, error } = await query;
  if (error) {
  console.error("RESERVATIONS DATABASE ERROR:", {
    code: error.code,
    message: error.message,
    details: error.details,
    hint: error.hint
  });

  throwIfError(error);
}
  res.json({ reservations: (data || []).map(mapReservation) });
}));

app.post("/api/v1/reservations", idempotencyRequired, asyncRoute(async (req, res) => {
  const input = validateReservation({ ...req.body, idempotencyKey: idempotencyKey(req) });
  const { data, error } = await adminSupabase.rpc("create_reservation", {
    p_guest_id: input.guestId,
    p_room_number: input.room,
    p_check_in: input.checkIn,
    p_check_out: input.checkOut,
    p_adults: input.adults,
    p_children_under6: input.childrenUnder6,
    p_children_over6: input.childrenOver6,
    p_extra_guests: input.extraGuests,
    p_plan: input.plan,
    p_idempotency_key: idempotencyKey(req),
    p_actor_id: req.staff.id,
  });
  throwIfError(error);
  res.status(201).json({ reservation: data });
}));
app.get("/api/v1/reservations/:id/payments/quote", asyncRoute(async (req, res) => {
  const serviceOnly = req.query.serviceOnly === "true";
  const { data, error } = await adminSupabase.rpc("payment_quote", {
    p_reservation_id: req.params.id,
    p_service_only: serviceOnly,
  });
  throwIfError(error);
  res.json({
    amountCents: data.amount_cents,
    currency: "PHP",
    description: data.description,
  });
}));

app.get('/api/v1/reservations/:id', asyncRoute(async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) throw new HttpError(422,'validation_error','Reservation ID must be numeric.');
  const { data, error } = await adminSupabase.from('reservations')
    .select('*,guest:guests(*),room:rooms(room_number,room_type:room_types(type_name))')
    .eq('reservation_id', req.params.id).maybeSingle();
  throwIfError(error);
  if (!data) throw new HttpError(404,'not_found','Reservation not found.');
  res.json({ reservation: mapReservation(data), guest: data.guest, room: data.room });
}));

// ==========================================
// PHASE 5 - HOUSEKEEPING API
// ==========================================

// GET ALL HOUSEKEEPING TASKS
app.get("/api/v1/housekeeping", asyncRoute(async (req, res) => {

  const { data, error } = await adminSupabase
    .from("housekeeping")
    .select(`
      task_id,
      room_id,
      user_id,
      task_type,
      priority,
      task_status,
      scheduled_date,
      assigned_staff_name,
      cleaning_notes,
      inspected_by,
      inspected_at,
      inspection_result,
      inspection_notes,
      approved_by,
      approved_at,
      rooms (
        room_number,
        room_status
      )
    `)
    .order("task_id", { ascending: false });

  if (error) {
    console.error("HOUSEKEEPING DATABASE ERROR:", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint
    });

    throwIfError(error);
  }

  res.json({
    tasks: data || []
  });

}));

// ==========================================
// PHASE 5.10 - HOUSEKEEPING INSPECTION HISTORY
// ==========================================

app.get(
  "/api/v1/housekeeping/:id/inspection-history",
  asyncRoute(async (req, res) => {

    const taskId = Number(req.params.id);

    if (!Number.isSafeInteger(taskId) || taskId <= 0) {
      throw new HttpError(
        422,
        "validation_error",
        "Invalid housekeeping task ID."
      );
    }

    // Verify housekeeping task exists
    const { data: task, error: taskError } =
      await adminSupabase
        .from("housekeeping")
        .select("task_id, room_id")
        .eq("task_id", taskId)
        .maybeSingle();

    throwIfError(taskError);

    if (!task) {
      throw new HttpError(
        404,
        "not_found",
        "Housekeeping task not found."
      );
    }

    // Retrieve inspection history
    const { data, error } = await adminSupabase
      .from("housekeeping_inspection_history")
      .select(`
        history_id,
        task_id,
        inspection_result,
        inspection_notes,
        inspected_by,
        inspected_at,
        recorded_at
      `)
      .eq("task_id", taskId)
      .order("inspected_at", { ascending: false });

    throwIfError(error);

    res.json({
      taskId,
      inspections: data || []
    });

  })
);

// ==========================================
// PHASE 5 - CREATE HOUSEKEEPING TASK
// ==========================================

app.post("/api/v1/housekeeping", asyncRoute(async (req, res) => {

  const {
    roomId,
    taskType,
    priority,
    assignedStaffName,
    scheduledDate,
    cleaningNotes
  } = req.body || {};

  const fields = {};

  const roomIdNumber = Number(roomId);

  if (!Number.isSafeInteger(roomIdNumber) || roomIdNumber <= 0) {
    fields.roomId = "Select a valid room.";
  }

  const cleanTaskType = clean(taskType, 101);
  const cleanPriority = clean(priority, 41);
  const cleanStaffName = clean(assignedStaffName, 151);
  const cleanNotes = clean(cleaningNotes, 500);

  if (!cleanTaskType || cleanTaskType.length > 100) {
    fields.taskType = "Task type is required (maximum 100 characters).";
  }

  if (!["low", "medium", "high"].includes(cleanPriority.toLowerCase())) {
    fields.priority = "Priority must be low, medium, or high.";
  }

  if (!cleanStaffName || cleanStaffName.length > 150) {
    fields.assignedStaffName = "Enter a valid assigned staff name.";
  }

  let schedule = null;

  if (scheduledDate !== undefined && scheduledDate !== null && scheduledDate !== "") {
    if (
      typeof scheduledDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate) ||
      !validISODate(scheduledDate)
    ) {
      fields.scheduledDate = "Use a valid YYYY-MM-DD date.";
    } else {
      schedule = scheduledDate;
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new HttpError(
      422,
      "validation_error",
      "Housekeeping validation failed.",
      fields
    );
  }

  // Verify room exists
  const { data: room, error: roomError } = await adminSupabase
    .from("rooms")
    .select("room_id, room_number, room_status")
    .eq("room_id", roomIdNumber)
    .maybeSingle();

  throwIfError(roomError);

  if (!room) {
    throw new HttpError(
      404,
      "room_not_found",
      "The selected room does not exist."
    );
  }

  // Check for unfinished housekeeping tasks
  const { data: existingTasks, error: taskError } = await adminSupabase
    .from("housekeeping")
    .select("task_id")
    .eq("room_id", roomIdNumber)
    .in("task_status", ["pending", "in_progress"])
    .limit(1);

  throwIfError(taskError);

  if (existingTasks?.length) {
    throw new HttpError(
      409,
      "housekeeping_conflict",
      "This room already has an unfinished housekeeping task."
    );
  }

  // Create housekeeping task
  const { data, error } = await adminSupabase
    .from("housekeeping")
    .insert({
      room_id: roomIdNumber,
      task_type: cleanTaskType,
      priority: cleanPriority.toLowerCase(),
      task_status: "pending",
      assigned_staff_name: cleanStaffName,
      scheduled_date: schedule,
      cleaning_notes: cleanNotes || null
    })
    .select()
    .single();

  if (error) {
    console.error("HOUSEKEEPING CREATE ERROR:", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint
    });

    throwIfError(error);
  }

  res.status(201).json({
    message: "Housekeeping task created successfully.",
    task: data
  });

}));

// ==========================================
// PHASE 5 - UPDATE HOUSEKEEPING TASK STATUS
// ==========================================

app.patch("/api/v1/housekeeping/:id/status", asyncRoute(async (req, res) => {

  const taskId = Number(req.params.id);
  const newStatus = clean(req.body?.status, 30).toLowerCase();

  if (!Number.isSafeInteger(taskId) || taskId <= 0) {
    throw new HttpError(
      422,
      "validation_error",
      "Invalid housekeeping task ID."
    );
  }

  const allowedStatuses = [
    "in_progress",
    "cleaned"
  ];

  if (!allowedStatuses.includes(newStatus)) {
    throw new HttpError(
      422,
      "validation_error",
      "Invalid housekeeping status.",
      {
        status: "Choose in_progress or cleaned."
      }
    );
  }

  // Retrieve existing task
  const { data: task, error: taskError } = await adminSupabase
    .from("housekeeping")
    .select("task_id, task_status")
    .eq("task_id", taskId)
    .maybeSingle();

  throwIfError(taskError);

  if (!task) {
    throw new HttpError(
      404,
      "not_found",
      "Housekeeping task not found."
    );
  }

  const currentStatus = task.task_status;

  // Enforce valid status transitions
  const transitions = {
    pending: "in_progress",
    in_progress: "cleaned"
  };

  if (transitions[currentStatus] !== newStatus) {
    throw new HttpError(
      409,
      "invalid_status_transition",
      `Cannot change housekeeping status from ${currentStatus} to ${newStatus}.`
    );
  }

  // Update only if status has not changed
  const { data, error } = await adminSupabase
    .from("housekeeping")
    .update({
      task_status: newStatus
    })
    .eq("task_id", taskId)
    .eq("task_status", currentStatus)
    .select()
    .maybeSingle();

  throwIfError(error);

  if (!data) {
    throw new HttpError(
      409,
      "status_conflict",
      "Housekeeping task was modified by another request."
    );
  }

  res.json({
    message: "Housekeeping status updated successfully.",
    task: data
  });

}));

// ==========================================
// PHASE 5 - HOUSEKEEPING ROOM INSPECTION
// ==========================================

app.post("/api/v1/housekeeping/:id/inspect", asyncRoute(async (req, res) => {

  const taskId = Number(req.params.id);

  const inspectionResult = clean(
    req.body?.inspectionResult,
    20
  ).toLowerCase();

  const inspectionNotes = clean(
    req.body?.inspectionNotes,
    1000
  );

  // Validate task ID
  if (!Number.isSafeInteger(taskId) || taskId <= 0) {
    throw new HttpError(
      422,
      "validation_error",
      "Invalid housekeeping task ID."
    );
  }

  // Validate inspection result
  if (!["passed", "failed"].includes(inspectionResult)) {
    throw new HttpError(
      422,
      "validation_error",
      "Inspection result must be passed or failed."
    );
  }

  // Retrieve housekeeping task
  const { data: task, error: taskError } = await adminSupabase
    .from("housekeeping")
    .select("task_id, room_id, task_status, inspection_result")
    .eq("task_id", taskId)
    .maybeSingle();

  throwIfError(taskError);

  if (!task) {
    throw new HttpError(
      404,
      "not_found",
      "Housekeeping task not found."
    );
  }

  // Only cleaned tasks can be inspected
  if (task.task_status !== "cleaned") {
    throw new HttpError(
      409,
      "inspection_not_allowed",
      "Housekeeping task must be cleaned before inspection."
    );
  }

  // Prevent duplicate inspection
  if (task.inspection_result !== null) {
    throw new HttpError(
      409,
      "already_inspected",
      "This housekeeping task has already been inspected."
    );
  }

  // Save inspection
  const { data, error } = await adminSupabase
    .from("housekeeping")
    .update({
      inspection_result: inspectionResult,
      inspection_notes: inspectionNotes || null,
      inspected_by: req.staff.id,
      inspected_at: new Date().toISOString()
    })
    .eq("task_id", taskId)
    .eq("task_status", "cleaned")
    .is("inspection_result", null)
    .select()
    .maybeSingle();

  throwIfError(error);

  if (!data) {
    throw new HttpError(
      409,
      "inspection_conflict",
      "This task was already inspected or modified."
    );
  }

  res.json({
    message: "Housekeeping inspection recorded successfully.",
    task: data
  });

}));

// ==========================================
// PHASE 5.9 - HOUSEKEEPING REWORK
// ==========================================

app.patch(
  "/api/v1/housekeeping/:id/rework",
  asyncRoute(async (req, res) => {

    const taskId = Number(req.params.id);

    if (!Number.isSafeInteger(taskId) || taskId <= 0) {
      throw new HttpError(
        422,
        "validation_error",
        "Invalid housekeeping task ID."
      );
    }

    // Retrieve existing task
    const { data: task, error: taskError } =
      await adminSupabase
        .from("housekeeping")
        .select(`
          task_id,
          room_id,
          task_status,
          inspection_result,
          approved_by,
          approved_at
        `)
        .eq("task_id", taskId)
        .maybeSingle();

    throwIfError(taskError);

    if (!task) {
      throw new HttpError(
        404,
        "not_found",
        "Housekeeping task not found."
      );
    }

    // Rework is allowed only after a failed inspection
    if (
      task.task_status !== "cleaned" ||
      task.inspection_result !== "failed"
    ) {
      throw new HttpError(
        409,
        "rework_not_allowed",
        "Only cleaned tasks with failed inspections can be reworked."
      );
    }

    // Approved tasks cannot be reopened
    if (
      task.approved_by !== null ||
      task.approved_at !== null
    ) {
      throw new HttpError(
        409,
        "already_approved",
        "Approved housekeeping tasks cannot be reopened."
      );
    }

    // Prevent another active task for the same room
    const { data: activeTasks, error: activeError } =
      await adminSupabase
        .from("housekeeping")
        .select("task_id")
        .eq("room_id", task.room_id)
        .in("task_status", ["pending", "in_progress"])
        .neq("task_id", taskId)
        .limit(1);

    throwIfError(activeError);

    if (activeTasks?.length) {
      throw new HttpError(
        409,
        "housekeeping_conflict",
        "This room already has another active housekeeping task."
      );
    }

    // Reset inspection and return task to cleaning
    const { data, error } = await adminSupabase
      .from("housekeeping")
      .update({
        task_status: "in_progress",

        inspection_result: null,
        inspection_notes: null,
        inspected_by: null,
        inspected_at: null,

        approved_by: null,
        approved_at: null
      })
      .eq("task_id", taskId)
      .eq("task_status", "cleaned")
      .eq("inspection_result", "failed")
      .is("approved_by", null)
      .is("approved_at", null)
      .select()
      .maybeSingle();

    throwIfError(error);

    if (!data) {
      throw new HttpError(
        409,
        "rework_conflict",
        "Housekeeping task was already modified."
      );
    }

    res.json({
      message: "Housekeeping task returned for rework.",
      task: data
    });

  })
);

// ==========================================
// PHASE 5 - HOUSEKEEPING APPROVAL
// ==========================================

app.post("/api/v1/housekeeping/:id/approve", asyncRoute(async (req, res) => {

  const taskId = Number(req.params.id);

  if (!Number.isSafeInteger(taskId) || taskId <= 0) {
    throw new HttpError(
      422,
      "validation_error",
      "Invalid housekeeping task ID."
    );
  }

  // Receptionist approval
  if (req.staff.role !== "Receptionist") {
    throw new HttpError(
      403,
      "forbidden",
      "Only Receptionists can approve housekeeping tasks."
    );
  }

  const { data: task, error: taskError } = await adminSupabase
    .from("housekeeping")
    .select(
      "task_id, room_id, task_status, inspection_result, approved_by"
    )
    .eq("task_id", taskId)
    .maybeSingle();

  throwIfError(taskError);

  if (!task) {
    throw new HttpError(
      404,
      "not_found",
      "Housekeeping task not found."
    );
  }

  if (
    task.task_status !== "cleaned" ||
    task.inspection_result !== "passed"
  ) {
    throw new HttpError(
      409,
      "approval_not_allowed",
      "Task must be cleaned and pass inspection before approval."
    );
  }

  if (task.approved_by !== null) {
    throw new HttpError(
      409,
      "already_approved",
      "This housekeeping task has already been approved."
    );
  }

  const { data, error } = await adminSupabase
    .from("housekeeping")
    .update({
      approved_by: req.staff.id,
      approved_at: new Date().toISOString()
    })
    .eq("task_id", taskId)
    .eq("task_status", "cleaned")
    .eq("inspection_result", "passed")
    .is("approved_by", null)
    .select()
    .maybeSingle();

  throwIfError(error);

  if (!data) {
    throw new HttpError(
      409,
      "approval_conflict",
      "This housekeeping task was already approved or modified."
    );
  }

  res.json({
    message: "Housekeeping task approved successfully.",
    task: data
  });

}));

// ==========================================
// PHASE 6 - MAINTENANCE / REPAIR REQUESTS API
// ==========================================

const maintenanceStatuses = [
  "pending",
  "in_progress",
  "completed"
];

const maintenanceUrgencies = [
  "Emergency",
  "High",
  "Normal",
  "Low"
];

const maintenanceTypes = [
  "Plumbing",
  "Electrical",
  "Aircon",
  "Furniture",
  "TV / Appliance",
  "Other"
];

function maintenanceId(value) {
  const id = Number(value);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpError(
      422,
      "validation_error",
      "Invalid maintenance report ID."
    );
  }

  return id;
}

// ==========================================
// GET ALL REPAIR REQUESTS
// ==========================================

app.get(
  "/api/v1/maintenance",
  asyncRoute(async (req, res) => {

    const { data, error } = await adminSupabase
      .from("maintenance_reports")
      .select(`
        report_id,
        room_id,
        user_id,
        incident_type,
        description,
        urgency_level,
        report_status,
        report_category,
        title,
        reported_at,
        assigned_personnel,
        resolution_notes,
        resolved_at,
        verified_by,
        verified_at,
        rooms (
          room_number,
          room_status
        )
      `)
      .eq("report_category", "repair")
      .order("reported_at", { ascending: false })
      .limit(500);

    throwIfError(error);

    res.json({
      reports: data || []
    });

  })
);

// ==========================================
// GET SINGLE REPAIR REQUEST
// ==========================================

app.get(
  "/api/v1/maintenance/:id",
  asyncRoute(async (req, res) => {

    const reportId = maintenanceId(req.params.id);

    const { data, error } = await adminSupabase
      .from("maintenance_reports")
      .select(`
        *,
        rooms (
          room_number,
          room_status
        )
      `)
      .eq("report_id", reportId)
      .eq("report_category", "repair")
      .maybeSingle();

    throwIfError(error);

    if (!data) {
      throw new HttpError(
        404,
        "not_found",
        "Repair request not found."
      );
    }

    res.json({
      report: data
    });

  })
);

// ==========================================
// CREATE REPAIR REQUEST
// ==========================================

app.post(
  "/api/v1/maintenance",
  asyncRoute(async (req, res) => {

    const body = req.body || {};
    const fields = {};

    const roomId = Number(body.roomId);

    const issueType = clean(body.issueType, 100);
    const description = clean(body.description, 400);
    const urgency = clean(body.urgency, 30);
    const assignedPersonnel = clean(
      body.assignedPersonnel,
      100
    );

    if (!Number.isSafeInteger(roomId) || roomId <= 0) {
      fields.roomId = "Select a valid room.";
    }

    if (!maintenanceTypes.includes(issueType)) {
      fields.issueType = "Select a valid issue type.";
    }

    if (description.length < 10) {
      fields.description =
        "Description must contain at least 10 characters.";
    }

    if (!maintenanceUrgencies.includes(urgency)) {
      fields.urgency = "Select a valid urgency level.";
    }

    if (
      assignedPersonnel &&
      !["Joy", "Ken", "Joel", "Mia"].includes(assignedPersonnel)
    ) {
      fields.assignedPersonnel =
        "Select a valid staff member.";
    }

    if (Object.keys(fields).length) {
      throw new HttpError(
        422,
        "validation_error",
        "Repair request validation failed.",
        fields
      );
    }

    // Verify room exists
    const { data: room, error: roomError } =
      await adminSupabase
        .from("rooms")
        .select("room_id, room_number, room_status")
        .eq("room_id", roomId)
        .maybeSingle();

    throwIfError(roomError);

    if (!room) {
      throw new HttpError(
        404,
        "room_not_found",
        "The selected room does not exist."
      );
    }

    // Prevent duplicate open repairs of the same type
    const { data: existing, error: existingError } =
      await adminSupabase
        .from("maintenance_reports")
        .select("report_id")
        .eq("report_category", "repair")
        .eq("room_id", roomId)
        .eq("incident_type", issueType)
        .in("report_status", ["pending", "in_progress"])
        .limit(1);

    throwIfError(existingError);

    if (existing?.length) {
      throw new HttpError(
        409,
        "repair_conflict",
        "An unfinished repair of this type already exists for this room."
      );
    }

    // Save repair request
    const { data, error } = await adminSupabase
      .from("maintenance_reports")
      .insert({
        room_id: roomId,
        user_id: req.staff.id,
        incident_type: issueType,
        description,
        urgency_level: urgency,
        report_status: "pending",
        report_category: "repair",
        title: `${issueType} - Room ${room.room_number}`,
        assigned_personnel: assignedPersonnel || null
      })
      .select()
      .single();

    throwIfError(error);

    res.status(201).json({
      message: "Repair request created successfully.",
      report: data
    });

  })
);

// ==========================================
// UPDATE REPAIR STATUS
// ==========================================

app.patch(
  "/api/v1/maintenance/:id/status",
  asyncRoute(async (req, res) => {

    const reportId = maintenanceId(req.params.id);

    const newStatus = clean(
      req.body?.status,
      30
    ).toLowerCase();

    if (!maintenanceStatuses.includes(newStatus)) {
      throw new HttpError(
        422,
        "validation_error",
        "Invalid maintenance status.",
        {
          status: "Choose pending, in_progress, or completed."
        }
      );
    }

    const { data: report, error: reportError } =
      await adminSupabase
        .from("maintenance_reports")
        .select("report_id, report_status")
        .eq("report_id", reportId)
        .eq("report_category", "repair")
        .maybeSingle();

    throwIfError(reportError);

    if (!report) {
      throw new HttpError(
        404,
        "not_found",
        "Repair request not found."
      );
    }

    const transitions = {
      pending: "in_progress",
      in_progress: "completed"
    };

    if (transitions[report.report_status] !== newStatus) {
      throw new HttpError(
        409,
        "invalid_status_transition",
        `Cannot change repair status from ${report.report_status} to ${newStatus}.`
      );
    }

    const updates = {
      report_status: newStatus
    };

    if (newStatus === "completed") {
      const resolutionNotes = clean(
        req.body?.resolutionNotes,
        500
      );

      if (resolutionNotes.length < 10) {
        throw new HttpError(
          422,
          "validation_error",
          "Resolution notes must contain at least 10 characters.",
          {
            resolutionNotes: "Describe the completed repair."
          }
        );
      }

      updates.resolution_notes = resolutionNotes;
      updates.resolved_at = new Date().toISOString();
    }

    const { data, error } = await adminSupabase
      .from("maintenance_reports")
      .update(updates)
      .eq("report_id", reportId)
      .eq("report_category", "repair")
      .eq("report_status", report.report_status)
      .select()
      .maybeSingle();

    throwIfError(error);

    if (!data) {
      throw new HttpError(
        409,
        "status_conflict",
        "Repair request was modified by another request."
      );
    }

    res.json({
      message: "Repair status updated successfully.",
      report: data
    });

  })
);

// ==========================================
// PHASE 7 - CREATE INCIDENT REPORT
// ==========================================

app.post(
  "/api/v1/incidents",
  asyncRoute(async (req, res) => {

    const body = req.body || {};
    const fields = {};

    const roomId = Number(body.roomId);

    const incidentType = clean(
      body.incidentType,
      100
    );

    const description = clean(
      body.description,
      400
    );

    const urgency = clean(
      body.urgency,
      30
    );

    const allowedTypes = [
      "Hazard",
      "Damage",
      "Injury",
      "Fire / emergency",
      "Guest complaint",
      "Other"
    ];

    const allowedUrgencies = [
      "Low",
      "Normal"
    ];

    // Validate room
    if (
      !Number.isSafeInteger(roomId) ||
      roomId <= 0
    ) {
      fields.roomId = "Select a valid room.";
    }

    // Validate incident type
    if (!allowedTypes.includes(incidentType)) {
      fields.incidentType =
        "Select a valid incident type.";
    }

    // Validate description
    if (
      description.length < 10 ||
      description.length > 400
    ) {
      fields.description =
        "Description must contain 10-400 characters.";
    }

    // High and Emergency require additional safeguards
    if (!allowedUrgencies.includes(urgency)) {
      fields.urgency =
        "Only Low and Normal incidents are currently supported. High and Emergency incidents require additional room safety checks.";
    }

    // Fire and injury reports need elevated handling
    if (
      incidentType === "Fire / emergency" ||
      incidentType === "Injury"
    ) {
      fields.incidentType =
        "This incident type requires the High/Emergency safety workflow, which is not yet enabled.";
    }

    if (Object.keys(fields).length) {
      throw new HttpError(
        422,
        "validation_error",
        "Incident validation failed.",
        fields
      );
    }

    // Verify room exists
    const { data: room, error: roomError } =
      await adminSupabase
        .from("rooms")
        .select(`
          room_id,
          room_number,
          room_status
        `)
        .eq("room_id", roomId)
        .maybeSingle();

    throwIfError(roomError);

    if (!room) {
      throw new HttpError(
        404,
        "room_not_found",
        "The selected room does not exist."
      );
    }

    // Prevent duplicate open incidents
    const { data: existing, error: existingError } =
      await adminSupabase
        .from("maintenance_reports")
        .select("report_id")
        .eq("report_category", "incident")
        .eq("room_id", roomId)
        .eq("incident_type", incidentType)
        .in("report_status", [
          "pending",
          "in_progress"
        ])
        .limit(1);

    throwIfError(existingError);

    if (existing?.length) {
      throw new HttpError(
        409,
        "incident_conflict",
        "An open incident of this type already exists for this room."
      );
    }

    // Create incident report
    const { data, error } = await adminSupabase
      .from("maintenance_reports")
      .insert({
        room_id: roomId,
        user_id: req.staff.id,
        incident_type: incidentType,
        description,
        urgency_level: urgency,
        report_status: "pending",
        report_category: "incident",
        title: `${incidentType} - Room ${room.room_number}`
      })
      .select()
      .single();

    throwIfError(error);

    res.status(201).json({
      message: "Incident report created successfully.",
      incident: data
    });

  })
);

// ==========================================
// PHASE 7.5 - UPDATE INCIDENT STATUS
// ==========================================

app.patch(
  "/api/v1/incidents/:id/status",
  asyncRoute(async (req, res) => {

    const reportId = Number(req.params.id);

    const newStatus = clean(
      req.body?.status,
      30
    ).toLowerCase();

    // Validate report ID
    if (!Number.isSafeInteger(reportId) || reportId <= 0) {
      throw new HttpError(
        422,
        "validation_error",
        "Invalid incident report ID."
      );
    }

    // Validate status
    const allowedStatuses = [
      "in_progress",
      "completed"
    ];

    if (!allowedStatuses.includes(newStatus)) {
      throw new HttpError(
        422,
        "validation_error",
        "Invalid incident status.",
        {
          status: "Choose in_progress or completed."
        }
      );
    }

    // Retrieve existing incident
    const { data: incident, error: incidentError } =
      await adminSupabase
        .from("maintenance_reports")
        .select(`
          report_id,
          room_id,
          report_status,
          report_category
        `)
        .eq("report_id", reportId)
        .eq("report_category", "incident")
        .maybeSingle();

    throwIfError(incidentError);

    if (!incident) {
      throw new HttpError(
        404,
        "not_found",
        "Incident report not found."
      );
    }

    // Enforce valid status transitions
    const transitions = {
      pending: "in_progress",
      in_progress: "completed"
    };

    const currentStatus = incident.report_status;

    if (transitions[currentStatus] !== newStatus) {
      throw new HttpError(
        409,
        "invalid_status_transition",
        `Cannot change incident status from ${currentStatus} to ${newStatus}.`
      );
    }

    const updates = {
      report_status: newStatus
    };

    // Resolution notes required for completion
    if (newStatus === "completed") {

      const resolutionNotes = clean(
        req.body?.resolutionNotes,
        501
      );

      if (
        resolutionNotes.length < 10 ||
        resolutionNotes.length > 500
      ) {
        throw new HttpError(
          422,
          "validation_error",
          "Resolution notes must contain 10-500 characters.",
          {
            resolutionNotes: "Describe how the incident was resolved."
          }
        );
      }

      updates.resolution_notes = resolutionNotes;
      updates.resolved_at = new Date().toISOString();

      // Record who verified the resolution
      updates.verified_by = req.staff.id;
      updates.verified_at = new Date().toISOString();
    }

    // Update only if current status has not changed
    const { data, error } = await adminSupabase
      .from("maintenance_reports")
      .update(updates)
      .eq("report_id", reportId)
      .eq("report_category", "incident")
      .eq("report_status", currentStatus)
      .select()
      .maybeSingle();

    throwIfError(error);

    if (!data) {
      throw new HttpError(
        409,
        "status_conflict",
        "Incident report was modified by another request."
      );
    }

    res.json({
      message: "Incident status updated successfully.",
      incident: data
    });

  })
);

// ==========================================
// PHASE 7 - INCIDENT REPORTS API
// ==========================================

// GET ALL INCIDENT REPORTS
app.get(
  "/api/v1/incidents",
  asyncRoute(async (req, res) => {

    const { data, error } = await adminSupabase
      .from("maintenance_reports")
      .select(`
        report_id,
        room_id,
        user_id,
        incident_type,
        description,
        urgency_level,
        report_status,
        report_category,
        title,
        reported_at,
        assigned_personnel,
        resolution_notes,
        resolved_at,
        verified_by,
        verified_at,
        rooms (
          room_number,
          room_status
        )
      `)
      .eq("report_category", "incident")
      .order("reported_at", { ascending: false })
      .limit(500);

    throwIfError(error);

    res.json({
      incidents: data || []
    });

  })
);

// ==========================================
// PHASE 8 - LOST & FOUND API
// ==========================================

function foundItemId(value) {
  const id = Number(value);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpError(
      422,
      "validation_error",
      "Invalid found item ID."
    );
  }

  return id;
}

// ==========================================
// GET ALL FOUND ITEMS
// ==========================================

app.get(
  "/api/v1/lost-found",
  asyncRoute(async (req, res) => {

    const { data, error } = await adminSupabase
      .from("found_items")
      .select(`
        *,
        rooms (
          room_number,
          room_status
        )
      `)
      .order("found_item_id", { ascending: false })
      .limit(500);

    throwIfError(error);

    res.json({
      items: data || []
    });

  })
);

// ==========================================
// REGISTER FOUND ITEM
// ==========================================

app.post(
  "/api/v1/lost-found",
  asyncRoute(async (req, res) => {

    const body = req.body || {};
    const fields = {};

    const roomId = Number(body.roomId);
    const itemName = clean(body.itemName, 81);
    const description = clean(body.description, 500);
    const locationFound = clean(body.locationFound, 100);
    const remarks = clean(body.remarks, 500);

    if (!Number.isSafeInteger(roomId) || roomId <= 0) {
      fields.roomId = "Select a valid room.";
    }

    if (itemName.length < 3 || itemName.length > 80) {
      fields.itemName =
        "Item name must contain 3-80 characters.";
    }

    if (!locationFound) {
      fields.locationFound = "Location found is required.";
    }

    if (Object.keys(fields).length) {
      throw new HttpError(
        422,
        "validation_error",
        "Found item validation failed.",
        fields
      );
    }

    const { data: room, error: roomError } =
      await adminSupabase
        .from("rooms")
        .select("room_id, room_number")
        .eq("room_id", roomId)
        .maybeSingle();

    throwIfError(roomError);

    if (!room) {
      throw new HttpError(
        404,
        "room_not_found",
        "Selected room does not exist."
      );
    }

    const { data, error } = await adminSupabase
      .from("found_items")
      .insert({
        room_id: roomId,
        user_id: req.staff.id,
        found_by: req.staff.id,
        item_name: itemName,
        description: description || null,
        location_found: locationFound,
        date_found: new Date().toISOString(),
        claim_status: "unclaimed",
        ownership_verified: false,
        remarks: remarks || null
      })
      .select()
      .single();

    throwIfError(error);

    res.status(201).json({
      message: "Found item registered successfully.",
      item: data
    });

  })
);

// ==========================================
// VERIFY OWNERSHIP AND CLAIM ITEM
// ==========================================

app.patch(
  "/api/v1/lost-found/:id/claim",
  asyncRoute(async (req, res) => {

    const itemId = foundItemId(req.params.id);

    const claimantName = clean(
      req.body?.claimantName,
      100
    );

    const claimantContact = clean(
      req.body?.claimantContact,
      30
    );

    if (claimantName.length < 2) {
      throw new HttpError(
        422,
        "validation_error",
        "Valid claimant name is required."
      );
    }

    if (!/^09\d{9}$/.test(claimantContact)) {
      throw new HttpError(
        422,
        "validation_error",
        "Contact number must contain 11 digits starting with 09."
      );
    }

    if (req.body?.ownershipVerified !== true) {
      throw new HttpError(
        422,
        "verification_required",
        "Staff must confirm ownership verification before releasing the item."
      );
    }

    const { data: item, error: itemError } =
      await adminSupabase
        .from("found_items")
        .select("found_item_id, claim_status, closed_at")
        .eq("found_item_id", itemId)
        .maybeSingle();

    throwIfError(itemError);

    if (!item) {
      throw new HttpError(
        404,
        "not_found",
        "Found item not found."
      );
    }

    if (item.claim_status !== "unclaimed" || item.closed_at) {
      throw new HttpError(
        409,
        "claim_not_allowed",
        "This item is already claimed or closed."
      );
    }

    const now = new Date().toISOString();

    const { data, error } = await adminSupabase
      .from("found_items")
      .update({
        claim_status: "claimed",
        claimant_name: claimantName,
        claimant_contact: claimantContact,
        ownership_verified: true,
        verified_by: req.staff.id,
        verified_at: now,
        claimed_at: now
      })
      .eq("found_item_id", itemId)
      .eq("claim_status", "unclaimed")
      .is("closed_at", null)
      .select()
      .maybeSingle();

    throwIfError(error);

    if (!data) {
      throw new HttpError(
        409,
        "claim_conflict",
        "Item was already claimed or modified."
      );
    }

    res.json({
      message: "Found item claimed successfully.",
      item: data
    });

  })
);

// ==========================================
// CLOSE CLAIMED FOUND ITEM
// ==========================================

app.patch(
  "/api/v1/lost-found/:id/close",
  asyncRoute(async (req, res) => {

    const itemId = foundItemId(req.params.id);

    const { data, error } = await adminSupabase
      .from("found_items")
      .update({
        closed_at: new Date().toISOString()
      })
      .eq("found_item_id", itemId)
      .eq("claim_status", "claimed")
      .eq("ownership_verified", true)
      .is("closed_at", null)
      .select()
      .maybeSingle();

    throwIfError(error);

    if (!data) {
      throw new HttpError(
        409,
        "close_not_allowed",
        "Item does not exist, is not verified and claimed, or is already closed."
      );
    }

    res.json({
      message: "Found item record closed successfully.",
      item: data
    });

  })
);

app.get("/api/v1/dashboard/front-desk", asyncRoute(async (_req, res) => {
  const { data, error } = await adminSupabase.rpc("front_desk_dashboard");
  throwIfError(error);
  res.json(data);
}));

app.get("/api/v1/services", asyncRoute(async (_req, res) => {

  const { data, error } = await adminSupabase
    .from("services")
    .select(`
      service_id,
      service_name,
      category,
      description,
      price,
      capacity,
      operating_hours,
      service_status,
      image_url,
      service_code
    `)
    .eq("service_status", "active")
    .order("service_name");

  if (error) {
    console.error("[SERVICES API ERROR]", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint
    });
  }

  throwIfError(error);

  res.json({
    services: data || []
  });

}));


app.get("/api/v1/reservations/:id/services", asyncRoute(async (req, res) => {
  console.log("[RESERVATION SERVICES] Reservation ID:", req.params.id);

  const { data: requests, error: requestsError } = await adminSupabase
    .from("service_requests")
    .select("*")
    .eq("reservation_id", req.params.id)
    .order("request_id", { ascending: false });

  if (requestsError) {
    console.error("[RESERVATION SERVICES ERROR]", requestsError);
  }

  throwIfError(requestsError);

  const requestIds = (requests || []).map(item => item.request_id);

  if (!requestIds.length) {
    return res.json({ serviceRequests: [] });
  }

  const { data: billLines, error: billError } = await adminSupabase
    .from("bill_lines")
    .select("service_request_id, paid, payment_id")
    .in("service_request_id", requestIds);

  if (billError) {
    console.error("[SERVICE PAYMENT STATUS ERROR]", billError);
  }

  throwIfError(billError);

  const paymentStatus = new Map();

  for (const line of billLines || []) {
    const key = String(line.service_request_id);

    paymentStatus.set(
      key,
      paymentStatus.get(key) === true ||
      line.paid === true
    );
  }

  const serviceRequests = (requests || []).map(item => ({
    ...item,
    paid: paymentStatus.get(String(item.request_id)) ?? false
  }));

  res.json({ serviceRequests });
}));

app.get("/api/v1/reservations/:id/service-payments", asyncRoute(async (req, res) => {
  const reservationId = Number(req.params.id);

  if (!Number.isSafeInteger(reservationId) || reservationId <= 0) {
    return res.status(400).json({
      error: {
        code: "invalid_reservation",
        message: "Invalid reservation ID."
      }
    });
  }

  const { data: bills, error: billError } = await adminSupabase
    .from("bills")
    .select("bill_id")
    .eq("reservation_id", reservationId);

  throwIfError(billError);

  const billIds = (bills || []).map(bill => bill.bill_id);

  if (!billIds.length) {
    return res.json({ payments: [] });
  }

  const { data, error } = await adminSupabase
    .from("payments")
    .select(
      "payment_id,bill_id,amount,payment_method,payment_type,payment_status,payment_reference,payment_date,paid_at"
    )
    .in("bill_id", billIds)
    .eq("payment_type", "service")
    .eq("payment_status", "paid")
    .order("payment_id", { ascending: false });

  throwIfError(error);

  res.json({ payments: data || [] });
}));


app.post("/api/v1/reservations/:id/services", idempotencyRequired, asyncRoute(async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items) || !items.length || items.length > 20) throw new HttpError(422, "validation_error", "Provide 1–20 service items.", { items: "Select service items." });
  const cleanItems = items.map((item) => ({
    serviceId: clean(item.serviceId || item.id, 64),
    quantity: Number(item.quantity ?? item.qty),
  }));
  if (cleanItems.some((item) => !item.serviceId || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20)) {
    throw new HttpError(422, "validation_error", "Service quantities must be whole numbers from 1–20.");
  }
  const { data, error } = await adminSupabase.rpc("add_service_requests", {
    p_reservation_id: req.params.id,
    p_items: cleanItems,
    p_note: clean(req.body.note, 500),
    p_idempotency_key: idempotencyKey(req),
    p_actor_id: req.staff.id,
  });
  throwIfError(error);
  res.status(201).json({ serviceRequests: data || [] });
}));

app.delete("/api/v1/reservations/:id/services/:serviceId", asyncRoute(async (req, res) => {
  console.log("[REMOVE SERVICE] Request:", {
    reservationId: req.params.id,
    serviceId: req.params.serviceId,
    actorId: req.staff.id,
  });

  const { data, error } = await adminSupabase.rpc("remove_service_request", {
    p_reservation_id: req.params.id,
    p_service_id: req.params.serviceId,
    p_actor_id: req.staff.id,
  });

  if (error) {
    console.error("[REMOVE SERVICE] Supabase error:", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
  }

  throwIfError(error);

  res.json({ serviceRequest: data });
}));


async function createPayMongoCheckout({ reservationId, serviceOnly = false, extraMetadata = {} }) {
  const secret = process.env.PAYMONGO_SECRET_KEY;
  if (!secret?.startsWith("sk_test_")) throw new HttpError(503, "paymongo_test_key_required", "PayMongo test mode is not configured.");
  const { data: quote, error } = await adminSupabase.rpc("payment_quote", {
    p_reservation_id: reservationId,
    p_service_only: serviceOnly,
  });
  throwIfError(error);
  if (!quote || !Number.isInteger(quote.amount_cents) || quote.amount_cents <= 0) {
    throw new HttpError(409, "nothing_due", "There is no outstanding amount to pay.");
  }
  const key = extraMetadata.idempotency_key;
  const lineItems = [{
    name: clean(quote.description || `Oakhaven reservation ${reservationId}`, 200),
    amount: quote.amount_cents,
    currency: "PHP",
    quantity: 1,
  }];
  let successUrl;
  let cancelUrl;
  try {
    successUrl = new URL(process.env.PAYMONGO_SUCCESS_URL || "");
    cancelUrl = new URL(process.env.PAYMONGO_CANCEL_URL || "");
  } catch {
    throw new HttpError(503, "paymongo_urls_required", "PayMongo success and cancel URLs must be configured as valid HTTP(S) URLs.");
  }
  if (!["http:", "https:"].includes(successUrl.protocol) || !["http:", "https:"].includes(cancelUrl.protocol)) {
    throw new HttpError(503, "paymongo_urls_required", "PayMongo success and cancel URLs must be valid HTTP(S) URLs.");
  }
  successUrl.searchParams.set("ref", reservationId);
  successUrl.searchParams.set("serviceOnly", String(serviceOnly));
  cancelUrl.searchParams.set("ref", reservationId);
  cancelUrl.searchParams.set("serviceOnly", String(serviceOnly));
  const payload = {
    data: {
      attributes: {
        billing: quote.customer ? {
          name: `${quote.customer.first_name} ${quote.customer.last_name}`,
          email: quote.customer.email,
          phone: quote.customer.phone,
        } : undefined,
        description: clean(quote.description, 255),
        line_items: lineItems,
        payment_method_types: paymongoMethods,
        reference_number: reservationId,
        send_email_receipt: true,
        show_description: true,
        show_line_items: true,
        success_url: successUrl.toString(),
        cancel_url: cancelUrl.toString(),
        metadata: { reservation_id: reservationId, service_only: String(serviceOnly), ...extraMetadata },
      },
    },
  };
  if (!payload.data.attributes.success_url || !payload.data.attributes.cancel_url) {
    throw new HttpError(503, "paymongo_urls_required", "PayMongo success and cancel URLs are not configured.");
  }
  const response = await fetch(`${paymongoBase}/checkout_sessions`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${secret}:`).toString("base64")}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "Idempotency-Key": key,
    },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    console.error("PayMongo checkout failed", { status: response.status, providerErrors: result?.errors?.map((item) => item.code) });
    throw new HttpError(502, "paymongo_checkout_failed", "PayMongo could not create the checkout session.");
  }
  const checkout = result?.data;
  if (!checkout?.id || !checkout?.attributes?.checkout_url) {
    throw new HttpError(502, "paymongo_invalid_response", "PayMongo returned an invalid checkout response.");
  }
  const { data: bill, error: billError } = await adminSupabase
  .from("bills")
  .select("bill_id")
  .eq("reservation_id", reservationId)
  .maybeSingle();

throwIfError(billError);

if (!bill) {
  throw new HttpError(
    404,
    "bill_not_found",
    "No bill found for this reservation."
  );
}

const { error: saveError } = await adminSupabase
  .from("paymongo_checkouts")
  .insert({
    checkout_id: checkout.id,
    reservation_id: Number(reservationId),
    bill_id: bill.bill_id,
    amount_cents: quote.amount_cents,
    currency: "PHP",
    service_only: serviceOnly,
    checkout_url: checkout.attributes.checkout_url,
    idempotency_key: key,
    checkout_status: "pending"
  });

throwIfError(saveError);
  return { checkoutId: checkout.id, checkoutUrl: checkout.attributes.checkout_url, amountCents: quote.amount_cents };
}

app.post("/api/v1/reservations/:id/payments/paymongo/checkout-sessions", idempotencyRequired, asyncRoute(async (req, res) => {
  const result = await createPayMongoCheckout({
    reservationId: req.params.id,
    serviceOnly: req.body?.serviceOnly === true,
    extraMetadata: { idempotency_key: idempotencyKey(req), actor_id: req.staff.id },
  });
  res.status(201).json(result);
}));
app.post("/api/v1/payments/paymongo/checkout-sessions", idempotencyRequired, asyncRoute(async (req, res) => {
  const reservationId = clean(req.body?.reservationId, 64);
  if (!reservationId) throw new HttpError(422, "validation_error", "Reservation ID is required.");
  const result = await createPayMongoCheckout({
    reservationId,
    serviceOnly: req.body?.serviceOnly === true,
    extraMetadata: { idempotency_key: idempotencyKey(req), actor_id: req.staff.id },
  });
  res.status(201).json(result);
}));

app.get(
  "/api/v1/payments/paymongo/checkout-sessions/:checkoutId",
  asyncRoute(async (req, res) => {

    const { data, error } = await adminSupabase
      .from("paymongo_checkouts")
      .select(`
        checkout_id,
        reservation_id,
        amount_cents,
        currency,
        service_only,
        checkout_status,
        payment_id,
        created_at,
        completed_at
      `)
      .eq("checkout_id", req.params.checkoutId)
      .maybeSingle();

    throwIfError(error);

    if (!data) {
      throw new HttpError(
        404,
        "not_found",
        "Checkout session not found."
      );
    }

    res.json({
      checkoutId: data.checkout_id,
      reservationId: data.reservation_id,
      amountCents: data.amount_cents,
      currency: data.currency,
      serviceOnly: data.service_only,
      status: data.checkout_status,
      paymentId: data.payment_id,
      createdAt: data.created_at,
      completedAt: data.completed_at
    });

  })
);

app.get("/api/v1/reservations/:id/payments", asyncRoute(async (req, res) => {

  const reservationId = Number(req.params.id);

  if (!Number.isSafeInteger(reservationId) || reservationId <= 0) {
    throw new HttpError(
      422,
      "validation_error",
      "Invalid reservation ID."
    );
  }

  const { data: bill, error: billError } = await adminSupabase
    .from("bills")
    .select("bill_id, reservation_id, total_amount, balance, bill_status")
    .eq("reservation_id", reservationId)
    .maybeSingle();

  throwIfError(billError);

  if (!bill) {
    throw new HttpError(
      404,
      "bill_not_found",
      "No bill found for this reservation."
    );
  }

  const { data: payments, error: paymentError } = await adminSupabase
    .from("payments")
    .select(`
      payment_id,
      amount,
      payment_method,
      payment_type,
      payment_status,
      payment_reference,
      payment_date,
      paid_at
    `)
    .eq("bill_id", bill.bill_id)
    .order("payment_id", { ascending: true });

  throwIfError(paymentError);

  res.json({
    reservationId,
    bill: {
      id: bill.bill_id,
      total: Number(bill.total_amount),
      balance: Number(bill.balance),
      status: bill.bill_status
    },
    payments: (payments || []).map(payment => ({
      id: payment.payment_id,
      amount: Number(payment.amount),
      method: payment.payment_method,
      type: payment.payment_type,
      status: payment.payment_status,
      reference: payment.payment_reference,
      paymentDate: payment.payment_date,
      paidAt: payment.paid_at
    }))
  });

}));

app.post("/api/v1/reservations/:id/payments/cash", idempotencyRequired, asyncRoute(async (req, res) => {
  const amountCents = Number(req.body?.amountCents);
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw new HttpError(422, "validation_error", "Amount must be positive integer centavos.");
  const { data, error } = await adminSupabase.rpc("record_cash_payment", {
    p_reservation_id: req.params.id, p_amount_cents: amountCents,
    p_idempotency_key: idempotencyKey(req), p_actor_id: req.staff.id,
    p_service_only: req.body?.serviceOnly === true,
  });
  throwIfError(error);
  res.status(201).json({ payment: data });
}));

app.post("/api/v1/reservations/:id/check-in", asyncRoute(async (req, res) => {
  const { data, error } = await adminSupabase.rpc("check_in_reservation", {
    p_reservation_id: req.params.id, p_actor_id: req.staff.id,
  });
  throwIfError(error);
  res.json({ reservation: data });
}));
app.post("/api/v1/reservations/:id/check-out", asyncRoute(async (req, res) => {
  const { data, error } = await adminSupabase.rpc("check_out_reservation", {
    p_reservation_id: req.params.id, p_actor_id: req.staff.id,
  });
  throwIfError(error);
  res.json({ reservation: data });
}));
app.post("/api/v1/reservations/:id/transfer", asyncRoute(async (req, res) => {
  const room = Number(req.body?.toRoom);
  const reason = clean(req.body?.reason, 500);
  if (!Number.isInteger(room) || !reason) throw new HttpError(422, "validation_error", "Destination room and transfer reason are required.");
  const { data, error } = await adminSupabase.rpc("transfer_reservation_room", {
    p_reservation_id: req.params.id, p_room_number: room,
    p_reason: reason, p_actor_id: req.staff.id,
  });
  throwIfError(error);
  res.json({ reservation: data });
}));
app.post("/api/v1/reservations/:id/extend", asyncRoute(async (req, res) => {
  throw new HttpError(501, "paid_extension_required", "Reservation extensions are disabled until extension charges can be quoted and paid.");
}));
app.post("/api/v1/reservations/:id/cancel", asyncRoute(async (req, res) => {
  const reason = clean(req.body?.reason, 500);
  if (!reason) throw new HttpError(422, "validation_error", "Cancellation reason is required.");
  const { data, error } = await adminSupabase.rpc("cancel_reservation", {
    p_reservation_id: req.params.id, p_reason: reason, p_actor_id: req.staff.id,
  });
  throwIfError(error);
  res.json({ reservation: data });
}));

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return res.status(status).json({
      error: { code: error.code, message: error.code === "LIMIT_FILE_SIZE" ? "Each ID image must be no larger than 5 MB." : "Invalid file upload." },
    });
  }
  if (error instanceof HttpError) {
    return res.status(error.status).json({
      error: { code: error.code, message: error.message, fields: error.fields },
    });
  }
  console.error("Unhandled API error", error);
  return res.status(500).json({ error: { code: "internal_error", message: "An unexpected server error occurred." } });
});

app.listen(port, () => {
  console.log(`Oakhaven API listening on port ${port} (${process.env.NODE_ENV || "development"})`);
});
