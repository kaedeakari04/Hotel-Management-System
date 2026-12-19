(function () {
  "use strict";

  const form = document.getElementById("guestForm");
  if (!form) return;

  const $ = (id) => document.getElementById(id);
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png"]);
  const imageFiles = { front: null, back: null };
  const imageURLs = { front: null, back: null };
  let activeSide = "front";
  let stream = null;
  let saving = false;
  let pendingGuest = null;
  let pendingIdempotencyKey = null;

  const toast = (message) => {
    if (typeof window.toast === "function") return window.toast(message);
    const box = document.createElement("div");
    box.className = "toast";
    box.setAttribute("role", "status");
    box.textContent = message;
    document.body.append(box);
    window.setTimeout(() => box.remove(), 3500);
  };

  const normal = (value) => String(value ?? "").trim().replace(/\s+/g, " ");
  const dateFromForm = (value) => {
    const match = /^(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})$/.exec(normal(value));
    if (!match) return "";
    const month = Number(match[1]);
    const day = Number(match[2]);
    const year = Number(match[3]);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return "";
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  };
  const ageAtDate = (birthDate, today = new Date()) => {
    const [year, month, day] = birthDate.split("-").map(Number);
    let age = today.getFullYear() - year;
    if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) age--;
    return age;
  };
  const uniqueKey = () =>
    window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  function fieldError(field, message) {
    const namedControl = form.elements.namedItem(field);
    const control = namedControl instanceof RadioNodeList ? namedControl[0] : namedControl;
    if (!control) return;
    control.setCustomValidity(message || "");
    control.setAttribute("aria-invalid", message ? "true" : "false");
    const host = control.closest(".field");
    if (!host) return;
    let hint = host.querySelector(".validation-error");
    if (!hint) {
      hint = document.createElement("small");
      hint.className = "validation-error";
      hint.id = `${field}-validation-error`;
      hint.setAttribute("aria-live", "polite");
      host.append(hint);
    }
    control.setAttribute("aria-describedby", hint.id);
    hint.textContent = message || "";
    hint.hidden = !message;
  }

  function clearErrors() {
    form.querySelectorAll(".validation-error").forEach((hint) => {
      hint.textContent = "";
      hint.hidden = true;
    });
    for (const control of form.elements) {
      if (control.name) {
        control.setCustomValidity("");
        control.setAttribute("aria-invalid", "false");
      }
    }
  }

  function validateForm() {
    clearErrors();
    const value = (name) => normal(new FormData(form).get(name));
    const errors = {};
    const nameRule = /^\p{L}[\p{L}\p{M} .'-]{0,49}$/u;
    const firstName = value("firstName");
    const middleName = value("middleName");
    const lastName = value("lastName");
    const email = value("guestEmail").toLowerCase();
    const phoneNumber = value("phoneNumber").replace(/[\s().-]/g, "");
    const callingCode = value("countryCode");
    const birthDate = dateFromForm(value("birthDate"));
    const idNumber = value("idNumber").toUpperCase();
    const idExpiry = value("idExpiry") ? dateFromForm(value("idExpiry")) : "";
    const notes = value("notes");

    if (!nameRule.test(firstName)) errors.firstName = "Use letters, spaces, apostrophes, or hyphens (1–50 characters).";
    if (middleName && !nameRule.test(middleName)) errors.middleName = "Use valid name characters (up to 50 characters).";
    if (!nameRule.test(lastName)) errors.lastName = "Use letters, spaces, apostrophes, or hyphens (1–50 characters).";
    if (!birthDate) errors.birthDate = "Enter a valid date of birth.";
    else {
      const age = ageAtDate(birthDate);
      if (age < 18) errors.birthDate = "The primary guest must be at least 18 years old.";
      else if (age > 120) errors.birthDate = "Enter a plausible date of birth.";
    }
    if (!value("nationality")) errors.nationality = "Select a nationality.";
    if (!/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,63}$/.test(email)) errors.guestEmail = "Enter a valid email address.";
    if (!/^\+\d{1,4}$/.test(callingCode)) errors.countryCode = "Select a valid country calling code.";
    if (!/^\d{4,14}$/.test(phoneNumber) || (callingCode + phoneNumber).replace(/\D/g, "").length > 15) {
      errors.phoneNumber = "Enter a valid national number; the full international number must not exceed 15 digits.";
    }
    if (!value("country")) errors.country = "Select a country.";
    if (!value("province")) errors.province = "Select or enter a province or state.";
    if (!value("city")) errors.city = "Select or enter a city or municipality.";
    if (value("country") === "PH" ? !/^\d{4}$/.test(value("zip")) : !/^[A-Za-z0-9][A-Za-z0-9 -]{1,11}$/.test(value("zip"))) {
      errors.zip = value("country") === "PH"
        ? "A Philippine ZIP code must contain four digits."
        : "Enter a valid ZIP or postal code.";
    }
    if (value("street").length < 3 || value("street").length > 100) errors.street = "Enter 3–100 characters for the street address.";
    if (!/^[A-Z0-9-]{5,25}$/.test(idNumber)) errors.idNumber = "Use 5–25 letters, numbers, or hyphens.";
    if (value("idExpiry") && !idExpiry) errors.idExpiry = "Enter a valid expiration date.";
    if (idExpiry && idExpiry <= new Date().toISOString().slice(0, 10)) errors.idExpiry = "The ID expiration date must be in the future.";
    if (notes.length > 500) errors.notes = "Keep notes within 500 characters.";
    if (!imageFiles.front) errors.frontImage = "A front image of the ID is required.";

    Object.entries(errors).forEach(([field, message]) => {
      if (field === "frontImage") {
        $("idError").textContent = message;
        $("idError").hidden = false;
      } else {
        fieldError(field, message);
      }
    });

    if (Object.keys(errors).length) {
      const firstInvalid = form.querySelector('[aria-invalid="true"]');
      firstInvalid?.focus();
      return null;
    }

    const countryOption = $("country").selectedOptions[0];
    const guest = {
      namePrefix: value("namePrefix") || null,
      firstName,
      middleName: middleName || null,
      lastName,
      nameSuffix: value("nameSuffix") || null,
      gender: value("gender"),
      birthDate,
      nationality: value("nationality"),
      guestEmail: email,
      countryCode: callingCode,
      phoneNumber,
      phone: `${callingCode}${phoneNumber}`,
      country: countryOption?.dataset.name || countryOption?.textContent || value("country"),
      countryCodeISO: value("country"),
      province: $("province").selectedOptions[0]?.textContent?.trim() || value("province"),
      city: $("city").selectedOptions[0]?.textContent?.trim() || value("city"),
      zip: value("zip"),
      street: value("street"),
      idType: value("idType"),
      idNumber,
      idExpiry: idExpiry || null,
      notes,
    };

    const existing = window.HMS_API_ENABLED === true ? [] : loadGuests();
    const duplicateEmail = existing.some((item) => String(item.guestEmail || "").trim().toLowerCase() === email);
    const normalizePhoneDigits = (item) => {
      const digits = String(item.phone || "").replace(/\D/g, "");
      if ((item.country === "Philippines" || item.countryCodeISO === "PH" || !item.country) && /^0\d{10}$/.test(digits)) {
        return `63${digits.slice(1)}`;
      }
      return digits;
    };
    const duplicatePhone = existing.some((item) =>
      normalizePhoneDigits(item) === guest.phone.replace(/\D/g, "")
    );
    const duplicateId = existing.some((item) => String(item.idNumber || "").trim().toUpperCase() === idNumber);
    if (duplicateEmail) errors.guestEmail = "This email is already registered.";
    if (duplicatePhone) errors.phoneNumber = "This phone number is already registered.";
    if (duplicateId) errors.idNumber = "This ID number is already registered.";
    Object.entries(errors).forEach(([field, message]) => fieldError(field, message));
    return Object.keys(errors).length ? null : guest;
  }

  function loadGuests() {
    const raw = localStorage.getItem("guests");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("Saved guest data is invalid. Contact the administrator.");
    return parsed;
  }

  function nextGuestId() {
    const year = new Date().getFullYear();
    const ids = loadGuests()
      .map((guest) => new RegExp(`^GST-${year}-(\\d{4,})$`).exec(String(guest.id || "")))
      .filter(Boolean)
      .map((match) => Number(match[1]));
    return `GST-${year}-${String(Math.max(0, ...ids) + 1).padStart(4, "0")}`;
  }

  async function saveGuest(guest) {
    if (window.HMS_API_ENABLED === true) {
      if (!window.HMSApi) throw new Error("The authenticated guest API client is unavailable.");
      const body = new FormData();
      body.append("guest", JSON.stringify(guest));
      body.append("frontId", imageFiles.front, imageFiles.front.name);
      if (imageFiles.back) body.append("backId", imageFiles.back, imageFiles.back.name);
      const result = await window.HMSApi.request("/guests", {
        method: "POST",
        headers: {
          "Idempotency-Key": pendingIdempotencyKey,
        },
        body,
      });
      if (!result?.guest?.id) throw new Error("The server returned an invalid guest response.");
      return result.guest;
    }

    const record = {
      id: nextGuestId(),
      ...guest,
      documentStatus: "not-stored-demo-mode",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      revision: 1,
    };
    localStorage.setItem("guests", JSON.stringify([...loadGuests(), record]));
    return record;
  }

  function showError(message) {
    $("idError").textContent = message || "";
    $("idError").hidden = !message;
  }

  function renderImage(side) {
    const image = $(`${side}Photo`);
    const placeholder = $(`${side}Placeholder`);
    const file = imageFiles[side];
    image.hidden = !file;
    placeholder.hidden = !!file;
    if (imageURLs[side]) URL.revokeObjectURL(imageURLs[side]);
    imageURLs[side] = file ? URL.createObjectURL(file) : null;
    if (imageURLs[side]) image.src = imageURLs[side];
    else image.removeAttribute("src");
    $(`${side}RemoveBtn`).disabled = !file;
  }

  function stopCamera() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    $("video").srcObject = null;
    $("video").hidden = true;
    document.querySelectorAll("[data-camera-active]").forEach((button) => {
      button.removeAttribute("data-camera-active");
      button.textContent = "Take photo";
    });
  }

  async function startCamera(side) {
    if (!navigator.mediaDevices?.getUserMedia) {
      showError("Camera access is not available in this browser. Upload an image instead.");
      return;
    }
    stopCamera();
    activeSide = side;
    showError("");
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      $("video").srcObject = stream;
      $("video").hidden = false;
      $(`${side}CameraBtn`).dataset.cameraActive = "true";
      $(`${side}CameraBtn`).textContent = "Capture photo";
    } catch {
      showError("Unable to open the camera. Allow camera permission or upload an image instead.");
    }
  }

  function capturePhoto() {
    if (!stream) return;
    const video = $("video");
    if (!video.videoWidth || !video.videoHeight) {
      showError("The camera is not ready yet. Try again in a moment.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      showError("Unable to capture an image in this browser.");
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) return showError("The camera image could not be created.");
      imageFiles[activeSide] = new File([blob], `${activeSide}-id.jpg`, { type: "image/jpeg" });
      stopCamera();
      showError("");
      renderImage(activeSide);
    }, "image/jpeg", 0.88);
  }

  function pickFile(side) {
    stopCamera();
    activeSide = side;
    $("fileInput").value = "";
    $("fileInput").click();
  }

  function applyFile(file) {
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) return showError("Only JPG or PNG images are accepted.");
    if (file.size > MAX_IMAGE_BYTES) return showError("Each image must be no larger than 5 MB.");
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(image.src);
      imageFiles[activeSide] = file;
      showError("");
      renderImage(activeSide);
    };
    image.onerror = () => {
      URL.revokeObjectURL(image.src);
      showError("This file is not a readable image.");
    };
    image.src = URL.createObjectURL(file);
  }

  function setOptions(select, items, placeholder, getValue, getLabel) {
    select.replaceChildren(new Option(placeholder, ""));
    items.forEach((item) => select.add(new Option(getLabel(item), getValue(item))));
    select.disabled = items.length === 0;
  }

  function replaceWithManualInput(select, placeholder) {
    const input = document.createElement("input");
    input.id = select.id;
    input.name = select.name;
    input.required = select.required;
    input.placeholder = placeholder;
    input.autocomplete = select.id === "zip" ? "postal-code" : select.id === "city" ? "address-level2" : "address-level1";
    input.maxLength = select.id === "zip" ? 12 : 100;
    input.setAttribute("aria-label", select.labels[0]?.textContent || placeholder);
    select.replaceWith(input);
    return input;
  }

  function replaceWithSelect(element, placeholder) {
    if (element.tagName === "SELECT") return element;
    const select = document.createElement("select");
    select.id = element.id;
    select.name = element.name;
    select.required = element.required;
    select.disabled = true;
    select.add(new Option(placeholder, ""));
    element.replaceWith(select);
    return select;
  }

  async function setupDirectory() {
    const directory = window.OakhavenGuestDirectory;
    if (!directory) throw new Error("Guest directory module was not loaded.");

    const [countries, nationalities] = await Promise.all([
      directory.countries(),
      directory.nationalities(),
    ]);

    setOptions($("country"), countries, "Select country", (item) => item.code, (item) => item.name);
    const ph = countries.find((country) => country.code === "PH");
    if (ph) $("country").value = "PH";
    setOptions($("countryCode"), countries, "Select calling code", (item) => item.callingCode, (item) => `${item.callingCode} ${item.name}`);
    if (ph) $("countryCode").value = ph.callingCode;
    setOptions($("nationality"), nationalities, "Select nationality", (item) => typeof item === "string" ? item : item.name, (item) => typeof item === "string" ? item : item.name);
    if (ph?.nationality) $("nationality").value = ph.nationality;

    const country = $("country");
    async function loadRegions() {
      const requestedCountry = country.value;
      $("province").replaceChildren?.(new Option("Loading province / state…", ""));
      $("province").disabled = true;
      if ($("city").tagName === "SELECT") {
        $("city").replaceChildren(new Option("Select a province / state first", ""));
        $("city").disabled = true;
      } else {
        $("city").value = "";
      }
      if ($("zip").tagName === "SELECT") {
        $("zip").replaceChildren(new Option("Select a city first", ""));
        $("zip").disabled = true;
      } else {
        $("zip").value = "";
      }
      const selectedCountry = countries.find((item) => item.code === requestedCountry);
      const selectedCode = selectedCountry?.callingCode;
      if (selectedCode && countries.some((item) => item.callingCode === selectedCode)) {
        $("countryCode").value = selectedCode;
      }
      const rows = await directory.regions(requestedCountry);
      if (country.value !== requestedCountry) return;
      if (!rows.length) {
        replaceWithManualInput($("province"), "Enter province or state");
        replaceWithManualInput($("city"), "Enter city or municipality");
        replaceWithManualInput($("zip"), "Enter ZIP or postal code");
        $("locationNote").textContent = "Location data for this country is not configured; enter the address fields manually.";
      } else {
        const province = replaceWithSelect($("province"), "Select a province / state");
        const city = replaceWithSelect($("city"), "Select a province / state first");
        const zip = replaceWithSelect($("zip"), "Select a city first");
        setOptions(province, rows, "Select province / state", (item) => item.id, (item) => item.name);
        province.disabled = false;
        city.replaceChildren(new Option("Select a province / state first", ""));
        city.disabled = true;
        zip.replaceChildren(new Option("Select a city first", ""));
        zip.disabled = true;
        $("locationNote").textContent = "Choose each address field in order.";
      }
    }

    async function loadCities() {
      const province = $("province");
      if (province.tagName !== "SELECT") return;
      const requestedProvince = province.value;
      $("city").replaceChildren?.(new Option("Loading city / municipality…", ""));
      if ($("city").tagName === "SELECT") $("city").disabled = true;
      else $("city").value = "";
      if ($("zip").tagName === "SELECT") {
        $("zip").replaceChildren(new Option("Select a city first", ""));
        $("zip").disabled = true;
      } else {
        $("zip").value = "";
      }
      const rows = await directory.cities(requestedProvince);
      if ($("province").value !== requestedProvince) return;
      if (!rows.length) {
        replaceWithManualInput($("city"), "Enter city or municipality");
        replaceWithManualInput($("zip"), "Enter ZIP or postal code");
        $("locationNote").textContent = "City/postal-code data is not configured for this province; enter those values manually.";
      } else {
        const city = replaceWithSelect($("city"), "Select city / municipality");
        const zip = replaceWithSelect($("zip"), "Select a city first");
        setOptions(city, rows, "Select city / municipality", (item) => item.id, (item) => item.name);
        city.disabled = false;
        zip.replaceChildren(new Option("Select a city first", ""));
        zip.disabled = true;
      }
    }

    async function loadPostalCodes() {
      const city = $("city");
      if (city.tagName !== "SELECT") return;
      const requestedCity = city.value;
      $("zip").replaceChildren?.(new Option("Loading ZIP / postal code…", ""));
      if ($("zip").tagName === "SELECT") $("zip").disabled = true;
      else $("zip").value = "";
      const rows = await directory.postalCodes(requestedCity);
      if ($("city").value !== requestedCity) return;
      if (!rows.length) {
        replaceWithManualInput($("zip"), "Enter ZIP or postal code");
        $("locationNote").textContent = "Postal-code data is not configured for this city; enter the value manually.";
      } else {
        const zip = replaceWithSelect($("zip"), "Select ZIP / postal code");
        setOptions(zip, rows, "Select ZIP / postal code", (item) => typeof item === "string" ? item : item.code, (item) => typeof item === "string" ? item : item.code);
        zip.disabled = false;
      }
    }

    country.addEventListener("change", loadRegions);
    form.addEventListener("reset", () => {
      window.setTimeout(() => {
        if (ph) {
          country.value = ph.code;
          $("countryCode").value = ph.callingCode;
          $("nationality").value = ph.nationality;
          loadRegions();
        }
      });
    });
    form.addEventListener("change", (event) => {
      if (event.target.id === "province") loadCities();
      if (event.target.id === "city") loadPostalCodes();
    });
    await loadRegions();
  }

  async function persistPending(proceedToReservation) {
    if (saving || !pendingGuest) return;
    saving = true;
    $("noBtn").disabled = $("yesBtn").disabled = true;
    try {
      const guest = await saveGuest(pendingGuest);
      $("overlay").hidden = true;
      if (window.HMS_API_ENABLED !== true) {
        toast("Guest saved in demo storage. ID images were not retained; configure the secure server upload before using real IDs.");
      } else {
        toast("Guest profile and ID images saved.");
      }
      if (proceedToReservation) {
        location.href = "reservation.html?guest=" + encodeURIComponent(guest.id);
        return;
      }
      form.reset();
      pendingGuest = null;
      pendingIdempotencyKey = null;
      imageFiles.front = imageFiles.back = null;
      renderImage("front");
      renderImage("back");
      $("guestId").textContent = window.HMS_API_ENABLED === true ? "Generated securely when saved" : nextGuestId();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      if (error.fields && typeof error.fields === "object") {
        Object.entries(error.fields).forEach(([field, message]) => fieldError(field, message));
      }
      toast(error.message || "Guest could not be saved.");
    } finally {
      saving = false;
      $("noBtn").disabled = $("yesBtn").disabled = false;
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    showError("");
    try {
      pendingGuest = validateForm();
    } catch (error) {
      toast(error.message || "Guest data could not be validated.");
      return;
    }
    if (!pendingGuest) {
      form.reportValidity();
      return;
    }
    pendingIdempotencyKey = `guest-create-${uniqueKey()}`;
    $("overlay").hidden = false;
    $("yesBtn").focus();
  });

  form.addEventListener("input", (event) => {
    if (event.target.name) fieldError(event.target.name, "");
  });
  form.addEventListener("change", (event) => {
    if (event.target.name) fieldError(event.target.name, "");
  });

  $("frontUploadBtn").addEventListener("click", () => pickFile("front"));
  $("backUploadBtn").addEventListener("click", () => pickFile("back"));
  $("frontCameraBtn").addEventListener("click", () => stream && activeSide === "front" ? capturePhoto() : startCamera("front"));
  $("backCameraBtn").addEventListener("click", () => stream && activeSide === "back" ? capturePhoto() : startCamera("back"));
  $("frontRemoveBtn").addEventListener("click", () => { imageFiles.front = null; renderImage("front"); });
  $("backRemoveBtn").addEventListener("click", () => { imageFiles.back = null; renderImage("back"); });
  $("fileInput").addEventListener("change", (event) => applyFile(event.target.files?.[0]));
  $("noBtn").addEventListener("click", () => persistPending(false));
  $("yesBtn").addEventListener("click", () => persistPending(true));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("overlay").hidden && !saving) $("overlay").hidden = true;
  });

  form.addEventListener("reset", () => {
    stopCamera();
    pendingGuest = null;
    pendingIdempotencyKey = null;
    imageFiles.front = imageFiles.back = null;
    showError("");
    window.setTimeout(() => {
      clearErrors();
      renderImage("front");
      renderImage("back");
      $("guestId").textContent = window.HMS_API_ENABLED === true ? "Generated securely when saved" : nextGuestId();
    });
  });

  setupDirectory().catch((error) => {
    console.error(error);
    toast("The guest reference lists could not be loaded.");
  });
  if (window.HMS_API_ENABLED === true) {
    $("guestId").textContent = "Generated securely when saved";
  } else {
    try {
      $("guestId").textContent = nextGuestId();
    } catch (error) {
      $("guestId").textContent = "Unavailable";
      toast(error.message);
    }
  }
})();
