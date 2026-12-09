// Existing Google Sheets RSVP API.
const API_URL = "https://script.google.com/macros/s/AKfycbxPXZKeLAA804TQ6y8O3dlA5jAZdHrAFPoAqdq8sGV5qHgpZpP5r2GGJNQixZNkVmtwAg/exec";

const guestSearch = document.getElementById("guestSearch");
const searchButton = document.getElementById("searchButton");
const searchMessage = document.getElementById("searchMessage");
const rsvpPanel = document.getElementById("rsvpPanel");
const confirmationPanel = document.getElementById("confirmationPanel");
const seatCount = document.getElementById("seatCount");
const guestRows = document.getElementById("guestRows");
const rsvpForm = document.getElementById("rsvpForm");
const formError = document.getElementById("formError");
const submitButton = document.getElementById("submitButton");
const changeGuestButton = document.getElementById("changeGuestButton");
const editRsvpButton = document.getElementById("editRsvpButton");
const newSearchButton = document.getElementById("newSearchButton");

let selectedGuest = null;
let existingResponse = null;

async function handleSearch() {
  const searchName = guestSearch.value.trim();

  if (!searchName) {
    setSearchMessage("Please enter the primary guest name.", "error");
    rsvpPanel.classList.add("hidden");
    confirmationPanel.classList.add("hidden");
    guestSearch.focus();
    return;
  }

  setSearchLoading(true);
  setSearchMessage("Searching for your invitation...");
  rsvpPanel.classList.add("hidden");
  confirmationPanel.classList.add("hidden");

  try {
    const searchUrl = API_URL + "?action=searchGuest&name=" + encodeURIComponent(searchName);
    const response = await fetch(searchUrl, { method: "GET", redirect: "follow" });

    if (!response.ok) throw new Error("Unable to connect to the RSVP database.");

    const result = await response.json();
    if (!result.success) {
      throw new Error(result.message || "The guest search could not be completed.");
    }

    if (!result.found) {
      selectedGuest = null;
      existingResponse = null;
      setSearchMessage(result.message || "Invitation not found. Please check the spelling.", "error");
      return;
    }

    selectedGuest = result.guest;
    existingResponse = result.existingResponse || null;
    setSearchMessage(
      result.message || `Invitation found. Welcome, ${selectedGuest.primaryGuestName}!`,
      "success"
    );
    renderRsvpForm(selectedGuest, existingResponse);
  } catch (error) {
    console.error("Guest search error:", error);
    setSearchMessage("We could not search the guest list. Please try again.", "error");
  } finally {
    setSearchLoading(false);
  }
}

function renderRsvpForm(guest, savedResponse = null) {
  selectedGuest = guest;
  existingResponse = savedResponse;
  seatCount.textContent = guest.reservedSeats;
  guestRows.innerHTML = "";
  formError.textContent = "";

  const savedGuests = savedResponse && Array.isArray(savedResponse.guests)
    ? savedResponse.guests
    : [];

  for (let index = 0; index < guest.reservedSeats; index += 1) {
    guestRows.appendChild(
      createGuestRow(index, guest.primaryGuestName, savedGuests[index] || null)
    );
  }

  confirmationPanel.classList.add("hidden");
  rsvpPanel.classList.remove("hidden");
  rsvpPanel.scrollIntoView({ behavior: "smooth", block: "start" });
}

function createGuestRow(index, primaryGuestName, savedGuest) {
  const row = document.createElement("div");
  row.className = "guest-row";

  const isPrimaryGuest = index === 0;
  const guestName = isPrimaryGuest ? primaryGuestName : (savedGuest?.name || "");
  const isAttending = savedGuest ? savedGuest.attending === true : isPrimaryGuest;
  const placeholder = isPrimaryGuest ? "Primary guest" : `Guest ${index + 1} full name`;

  row.innerHTML = `
    <span class="guest-number">${toRoman(index + 1)}.</span>
    <input type="text" class="guest-name"
      placeholder="${placeholder}"
      ${isPrimaryGuest || !isAttending ? "disabled" : ""}
      aria-label="Guest ${index + 1} name">
    <label class="attendance-toggle">
      <input type="checkbox" class="attending-checkbox"
        aria-label="Guest ${index + 1} attending" ${isAttending ? "checked" : ""}>
      <span class="toggle-track" aria-hidden="true"></span>
      <span class="toggle-label">${isAttending ? "Attending" : "Not attending"}</span>
    </label>
  `;

  const nameInput = row.querySelector(".guest-name");
  const attendingCheckbox = row.querySelector(".attending-checkbox");
  const toggleLabel = row.querySelector(".toggle-label");
  nameInput.value = guestName;

  attendingCheckbox.addEventListener("change", function () {
    const attending = attendingCheckbox.checked;
    toggleLabel.textContent = attending ? "Attending" : "Not attending";

    if (!isPrimaryGuest) {
      nameInput.disabled = !attending;
      if (attending) nameInput.focus();
      else nameInput.value = "";
    }

    formError.textContent = "";
  });

  return row;
}

function collectResponse() {
  if (!selectedGuest) {
    formError.textContent = "Please search for the invitation again.";
    return null;
  }

  const rows = [...guestRows.querySelectorAll(".guest-row")];
  const guests = rows.map(function (row, index) {
    const nameInput = row.querySelector(".guest-name");
    const attending = row.querySelector(".attending-checkbox").checked;
    const name = index === 0 ? selectedGuest.primaryGuestName : nameInput.value.trim();
    return { name: attending ? name : "", attending };
  });

  if (guests.some(guest => guest.attending && !guest.name)) {
    formError.textContent = "Please enter the name of every guest marked as attending.";
    return null;
  }

  if (guests.filter(guest => guest.attending).length > selectedGuest.reservedSeats) {
    formError.textContent = "The number of attendees exceeds the reserved seats.";
    return null;
  }

  return {
    action: "submitRSVP",
    guestId: selectedGuest.guestId,
    primaryGuestName: selectedGuest.primaryGuestName,
    reservedSeats: selectedGuest.reservedSeats,
    guests
  };
}

async function submitRSVP(event) {
  event.preventDefault();
  formError.textContent = "";

  const responseData = collectResponse();
  if (!responseData) return;

  setSubmitLoading(true);

  try {
    const requestBody = new URLSearchParams();
    requestBody.append("payload", JSON.stringify(responseData));

    const response = await fetch(API_URL, {
      method: "POST",
      redirect: "follow",
      body: requestBody
    });

    if (!response.ok) throw new Error("Unable to save the RSVP response.");

    const result = await response.json();
    if (!result.success) {
      throw new Error(result.message || "The RSVP response could not be saved.");
    }

    existingResponse = result.response;
    showConfirmation(result.response);
  } catch (error) {
    console.error("RSVP submission error:", error);
    formError.textContent = error.message || "We could not save your RSVP. Please try again.";
  } finally {
    setSubmitLoading(false);
  }
}

function showConfirmation(response) {
  const attendingNames = Array.isArray(response.allAttendingNames)
    ? response.allAttendingNames
    : [];

  document.getElementById("summaryPrimary").textContent = response.primaryGuestName;
  document.getElementById("summaryReserved").textContent = response.reservedSeats;
  document.getElementById("summaryAttending").textContent = response.attendingCount;
  document.getElementById("summaryNames").textContent =
    attendingNames.length ? attendingNames.join("\n") : "No attendees";

  rsvpPanel.classList.add("hidden");
  confirmationPanel.classList.remove("hidden");
  confirmationPanel.scrollIntoView({ behavior: "smooth", block: "start" });
}

function editExistingRsvp() {
  if (!selectedGuest) {
    resetSearch();
    return;
  }

  guestSearch.value = selectedGuest.primaryGuestName;
  handleSearch();
}

function resetSearch() {
  selectedGuest = null;
  existingResponse = null;
  guestSearch.value = "";
  guestRows.innerHTML = "";
  formError.textContent = "";
  rsvpPanel.classList.add("hidden");
  confirmationPanel.classList.add("hidden");
  setSearchMessage("Enter the name written on the invitation.");
  guestSearch.focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setSearchLoading(isLoading) {
  searchButton.disabled = isLoading;
  searchButton.textContent = isLoading ? "Searching..." : "Find Invitation";
  guestSearch.disabled = isLoading;
}

function setSubmitLoading(isLoading) {
  submitButton.disabled = isLoading;
  submitButton.textContent = isLoading ? "Saving RSVP..." : "Confirm RSVP";
}

function setSearchMessage(message, type = "") {
  searchMessage.textContent = message;
  searchMessage.className = `status-message ${type}`.trim();
}

function toRoman(number) {
  const romanNumbers = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
  return romanNumbers[number - 1] || number;
}

searchButton.addEventListener("click", handleSearch);
guestSearch.addEventListener("keydown", function (event) {
  if (event.key === "Enter") {
    event.preventDefault();
    handleSearch();
  }
});
rsvpForm.addEventListener("submit", submitRSVP);
changeGuestButton.addEventListener("click", resetSearch);
newSearchButton.addEventListener("click", resetSearch);
editRsvpButton.addEventListener("click", editExistingRsvp);

// Countdown to January 29, 2027, midnight Philippine time.
const weddingDate = new Date("2027-01-29T00:00:00+08:00");
const countdownDays = document.getElementById("countdownDays");
const countdownHours = document.getElementById("countdownHours");
const countdownMinutes = document.getElementById("countdownMinutes");
const countdownSeconds = document.getElementById("countdownSeconds");

function updateWeddingCountdown() {
  const remainingTime = Math.max(0, weddingDate.getTime() - Date.now());
  const days = Math.floor(remainingTime / 86400000);
  const hours = Math.floor((remainingTime % 86400000) / 3600000);
  const minutes = Math.floor((remainingTime % 3600000) / 60000);
  const seconds = Math.floor((remainingTime % 60000) / 1000);

  countdownDays.textContent = String(days).padStart(3, "0");
  countdownHours.textContent = String(hours).padStart(2, "0");
  countdownMinutes.textContent = String(minutes).padStart(2, "0");
  countdownSeconds.textContent = String(seconds).padStart(2, "0");
}

updateWeddingCountdown();
setInterval(updateWeddingCountdown, 1000);

// Center the visible script lettering on the same axis as the monogram.
function initHeroAlignment() {
  const titleParts = document.querySelectorAll("#page-title > span");
  const context = document.createElement("canvas").getContext("2d");
  if (!context || !titleParts.length) return;

  function alignTitle() {
    context.textAlign = "center";

    titleParts.forEach(function (part) {
      const style = window.getComputedStyle(part);
      context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;

      const metrics = context.measureText(part.textContent.trim());
      const left = metrics.actualBoundingBoxLeft;
      const right = metrics.actualBoundingBoxRight;

      if (Number.isFinite(left) && Number.isFinite(right)) {
        const shift = (left - right) / 2;
        part.style.setProperty("--title-center-shift", `${shift.toFixed(2)}px`);
      }
    });
  }

  let pendingFrame = 0;
  function scheduleAlignment() {
    if (pendingFrame) return;
    pendingFrame = window.requestAnimationFrame(function () {
      pendingFrame = 0;
      alignTitle();
    });
  }

  scheduleAlignment();
  window.addEventListener("resize", scheduleAlignment, { passive: true });

  if (document.fonts) {
    document.fonts.ready.then(scheduleAlignment);
  }
}

initHeroAlignment();
