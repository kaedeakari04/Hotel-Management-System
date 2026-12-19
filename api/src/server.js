import crypto from "node:crypto";
import express from "express";
import multer from "multer";
import { createClient } from "@supabase/supabase-js";

const requiredEnv = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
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
const paymongoBase = (process.env.PAYMONGO_API_BASE || "https://api.paymongo.com/v1").replace(/\/$/, "");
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
    const { data, error } = await publicSupabase.auth.getUser(token);
    if (error || !data.user) throw new HttpError(401, "unauthorized", "Session is invalid or expired.");
    const { data: profile, error: profileError } = await adminSupabase
      .from("staff_profiles").select("id,role,active").eq("id", data.user.id).maybeSingle();
    if (profileError) throwIfError(profileError);
    if (!profile || !profile.active) throw new HttpError(403, "staff_not_provisioned", "Ask the manager to provision your staff account.");
    req.staff = { id: data.user.id, email: data.user.email, role: profile.role };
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
  return {
    id: row.id,
    guestId: row.guest_id,
    guest: row.guest?.first_name ? `${row.guest.first_name} ${row.guest.last_name}` : row.guest_name,
    type: row.room?.room_type || row.room_type,
    room: row.room?.room_number || row.room_number,
    arrive: row.check_in,
    depart: row.check_out,
    checkIn: row.check_in,
    checkOut: row.check_out,
    paid: row.payment_status === "paid",
    status: row.status,
    paymentStatus: row.payment_status,
    total: Number(row.total_cents) / 100,
    totalCents: row.total_cents,
    revision: row.revision,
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

app.post("/api/v1/webhooks/paymongo", express.raw({ type: "application/json", limit: "1mb" }), asyncRoute(async (req, res) => {
  const secret = process.env.PAYMONGO_WEBHOOK_SECRET;
  if (!secret) throw new HttpError(503, "webhook_not_configured", "PayMongo webhook is not configured.");
  const signature = req.get("PayMongo-Signature") || "";
  const values = Object.fromEntries(signature.split(",").map((part) => part.trim().split("=", 2)));
  const timestamp = values.t;
  const testSignature = values.te;
  if (!timestamp || !testSignature || !Buffer.isBuffer(req.body)) {
    throw new HttpError(400, "invalid_signature", "Invalid PayMongo signature header.");
  }
  const timestampSeconds = Number(timestamp);
  if (!Number.isInteger(timestampSeconds) || Math.abs(Date.now() / 1000 - timestampSeconds) > 300) {
    throw new HttpError(400, "stale_signature", "PayMongo webhook signature is outside the allowed time window.");
  }
  const signedPayload = Buffer.concat([Buffer.from(`${timestamp}.`), req.body]);
  const expected = crypto.createHmac("sha256", secret).update(signedPayload).digest("hex");
  const provided = Buffer.from(testSignature, "hex");
  const calculated = Buffer.from(expected, "hex");
  if (provided.length !== calculated.length || !crypto.timingSafeEqual(provided, calculated)) {
    throw new HttpError(400, "invalid_signature", "PayMongo signature verification failed.");
  }
  const event = JSON.parse(req.body.toString("utf8"));
  const eventId = event?.data?.id;
  if (!eventId) throw new HttpError(400, "invalid_event", "PayMongo event is missing its ID.");
  const eventType = event?.data?.attributes?.type;
  const checkoutId = event?.data?.attributes?.data?.id;
  let confirmedPaymentId = "";
  if (eventType === "checkout_session.payment.paid" && checkoutId) {
    const secretKey = process.env.PAYMONGO_SECRET_KEY;
    if (!secretKey?.startsWith("sk_test_")) {
      throw new HttpError(503, "paymongo_test_key_required", "PayMongo test mode is not configured.");
    }
    const providerResponse = await fetch(`${paymongoBase}/checkout_sessions/${encodeURIComponent(checkoutId)}`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
        Accept: "application/json",
      },
    });
    const checkoutResult = await providerResponse.json().catch(() => null);
    if (!providerResponse.ok) throw new HttpError(502, "paymongo_status_failed", "Unable to verify PayMongo checkout status.");
    const attributes = checkoutResult?.data?.attributes;
    if (attributes?.status !== "paid") throw new HttpError(409, "payment_not_paid", "PayMongo has not confirmed this payment.");
    confirmedPaymentId = attributes.payments?.[0]?.id || attributes.payment_intent?.id || "";
  }
  const { data: inserted, error } = await adminSupabase.rpc("record_paymongo_event", { p_event_id: eventId, p_payload: event });
  throwIfError(error);
  if (!inserted) return res.status(200).json({ received: true, duplicate: true });
  if (eventType === "checkout_session.payment.paid" && checkoutId) {
    const { error: completeError } = await adminSupabase.rpc("complete_paymongo_payment", {
      p_checkout_id: checkoutId,
      p_payment_id: confirmedPaymentId,
      p_event_id: eventId,
    });
    throwIfError(completeError);
  }
  res.status(200).json({ received: true });
}));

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
  const { data: profile, error: profileError } = await adminSupabase.from("staff_profiles")
    .select("role,active").eq("id", data.user.id).maybeSingle();
  throwIfError(profileError);
  if (!profile?.active) {
    throw new HttpError(403, "staff_not_provisioned", "Ask the manager to provision your staff account.");
  }
  res.json({
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresAt: data.session.expires_at,
    role: profile.role,
    user: { id: data.user.id, email: data.user.email },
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
  let request = adminSupabase.from("guests")
    .select("id,first_name,middle_name,last_name,email,phone,birth_date,nationality")
    .order("created_at", { ascending: false }).limit(100);
  if (query) request = request.or(`first_name.ilike.%${query}%,last_name.ilike.%${query}%,email.ilike.%${query}%,phone.ilike.%${query}%`);
  const { data, error } = await request;
  throwIfError(error);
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

app.get("/api/v1/reservations", asyncRoute(async (req, res) => {
  const status = clean(req.query.status, 20);
  const search = searchTerm(req.query.q);
  let query = adminSupabase.from("reservations")
    .select("*,guest:guests(first_name,last_name),room:rooms(room_number,room_type)")
    .order("check_in").limit(500);
  if (status) query = query.eq("status", status);
  if (search) query = query.or(`id.ilike.%${search}%,guest_name.ilike.%${search}%`);
  const { data, error } = await query;
  throwIfError(error);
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
  res.status(201).json({ reservation: mapReservation(data) });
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
app.get("/api/v1/reservations/:id", asyncRoute(async (req, res) => {
  const { data, error } = await adminSupabase.from("reservations")
    .select("*,guest:guests(*),room:rooms(*)")
    .eq("id", req.params.id).maybeSingle();
  throwIfError(error);
  if (!data) throw new HttpError(404, "not_found", "Reservation not found.");
  res.json({ reservation: mapReservation(data), guest: data.guest, room: data.room });
}));

app.get("/api/v1/dashboard/front-desk", asyncRoute(async (_req, res) => {
  const { data, error } = await adminSupabase.rpc("front_desk_dashboard");
  throwIfError(error);
  res.json(data);
}));

app.get("/api/v1/services", asyncRoute(async (_req, res) => {
  const { data, error } = await adminSupabase.from("services")
    .select("id,name,description,unit_price_cents,active").eq("active", true).order("name");
  throwIfError(error);
  res.json({ services: data || [] });
}));
app.get("/api/v1/reservations/:id/services", asyncRoute(async (req, res) => {
  const { data, error } = await adminSupabase.from("service_requests")
    .select("*").eq("reservation_id", req.params.id).order("created_at");
  throwIfError(error);
  res.json({ serviceRequests: data || [] });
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
  const { data, error } = await adminSupabase.rpc("remove_service_request", {
    p_reservation_id: req.params.id,
    p_service_id: req.params.serviceId,
    p_actor_id: req.staff.id,
  });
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
  const { error: saveError } = await adminSupabase.from("payments").insert({
    reservation_id: reservationId,
    amount_cents: quote.amount_cents,
    currency: "PHP",
    provider: "paymongo",
    provider_checkout_id: checkout.id,
    idempotency_key: key,
    status: "pending",
    service_only: serviceOnly,
    created_by: extraMetadata.actor_id,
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
app.get("/api/v1/payments/paymongo/checkout-sessions/:checkoutId", asyncRoute(async (req, res) => {
  const { data, error } = await adminSupabase.from("payments")
    .select("id,reservation_id,amount_cents,currency,status,provider_checkout_id,created_at")
    .eq("provider_checkout_id", req.params.checkoutId).maybeSingle();
  throwIfError(error);
  if (!data) throw new HttpError(404, "not_found", "Checkout session not found.");
  res.json({ checkoutId: data.provider_checkout_id, reservationId: data.reservation_id, amountCents: data.amount_cents, status: data.status });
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
