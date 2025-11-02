import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getDatabase, ref, onValue, set, remove, query, orderByKey, limitToLast, onChildAdded, endAt, get } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { createTemperatureChart, createPressureChart } from "./charts-definition.js";
import { createTemperatureGauge } from "./gauges-definition.js";

// Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyBQ73GnOApmZ7XBi5Mdj2RjOj0vzrxFU7k",
  authDomain: "domotica-foda.firebaseapp.com",
  databaseURL: "https://domotica-foda-default-rtdb.firebaseio.com",
  projectId: "domotica-foda",
  storageBucket: "domotica-foda.firebasestorage.app",
  messagingSenderId: "149996934675",
  appId: "1:149996934675:web:5bb32d55c9f21511be91e6",
  measurementId: "G-3NN0S855BK"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const database = getDatabase(app);

// Export auth for use in auth.js
export { auth };


const epochToJsDate = (epochTime) => new Date(epochTime * 1000);

const epochToDateTime = (epochTime) => {
  if (!epochTime) return 'N/A';
  const date = epochToJsDate(epochTime);
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
};

// Validate and format sensor reading
const formatReading = (value) => (typeof value === 'number' ? value.toFixed(2) : 'N/A');

const plotValues = (chart, timestamp, value) => {
  if (!timestamp || typeof value !== 'number') return;
  const x = epochToJsDate(timestamp).getTime();
  const y = Number(value);
  const shift = chart.series[0].data.length > 40;
  chart.series[0].addPoint([x, y], true, shift, true);
};

// Manage Login/Logout UI
const setupUI = (user) => {
  const signupForm = document.querySelector('#signup-form'); // Asegurarse de tener la referencia
  console.log('setupUI called with user:', user ? user.email : null);
  if (user) {
    // Toggle UI elements for logged-in state
    loginElement.style.display = 'none';
    if (signupForm) signupForm.style.display = 'none';
    contentElement.style.display = 'block';
    authBarElement.style.display = 'block';
    userDetailsElement.style.display = 'block';
    userDetailsElement.innerHTML = user.email;

    const uid = user.uid;
    const dbPath = `UsersData/${uid}/readings`;
    const chartPath = `UsersData/${uid}/charts/range`;

    // Database references
    const dbRef = ref(database, dbPath);
    const acControlRef = ref(database, `UsersData/${uid}/acControl`);
    const chartRef = ref(database, chartPath);

    // Listener to delete data when 55 readings are reached
    onValue(dbRef, (snapshot) => {
      if (snapshot.numChildren() === 55) {
        remove(dbRef).then(() => {
          console.log('Deleted all readings as 55 were reached.');
        }).catch((error) => {
          console.error('Error deleting readings:', error);
        });
      }
    });

    // Initialize gauges
    gaugeT = createTemperatureGauge();
    gaugeT.draw();

    // Charts
    onValue(chartRef, (snapshot) => {
      const rawValue = snapshot.val();
      // Ensure chartRange is a positive integer; default to 100 if invalid
      const chartRange = Number.isInteger(Number(rawValue)) && Number(rawValue) > 0 ? Number(rawValue) : 100;

      // Destroy existing charts
      if (chartT) chartT.destroy();
      if (chartP) chartP.destroy();

      // Create new charts
      chartT = createTemperatureChart();
      chartP = createPressureChart();

      // Query and plot latest readings
      const readingsQuery = query(dbRef, orderByKey(), limitToLast(chartRange));
      onChildAdded(readingsQuery, (snapshot) => {
        const data = snapshot.val();
        console.log('Chart reading:', data);
        if (data && typeof data === 'object') {
          const { temperature, pressure, timestamp } = data;
          plotValues(chartT, timestamp, temperature);
          plotValues(chartP, timestamp, pressure);
        }
      });
    });

    // Update chart range
    chartsRangeInputElement.addEventListener('change', () => {
      const newValue = Number(chartsRangeInputElement.value);
      // Only update if the new value is a positive integer
      if (Number.isInteger(newValue) && newValue > 0) {
        set(chartRef, newValue);
      } else {
        console.warn('Invalid chart range input; must be a positive integer');
        chartsRangeInputElement.value = ''; // Clear invalid input
      }
    });

    // Checkboxes
    cardsCheckboxElement.addEventListener('change', () => {
      cardsReadingsElement.style.display = cardsCheckboxElement.checked ? 'block' : 'none';
    });

    gaugesCheckboxElement.addEventListener('change', () => {
      gaugesReadingsElement.style.display = gaugesCheckboxElement.checked ? 'block' : 'none';
    });

    chartsCheckboxElement.addEventListener('change', () => {
      chartsDivElement.style.display = chartsCheckboxElement.checked ? 'block' : 'none';
    });

    // Cards
    const lastReadingQuery = query(dbRef, orderByKey(), limitToLast(1));
    onChildAdded(lastReadingQuery, (snapshot) => {
      const data = snapshot.val();
      console.log('Card reading:', data);
      if (data && typeof data === 'object') {
        const { temperature, pressure, timestamp } = data;
        tempElement.innerHTML = formatReading(temperature);
        presElement.innerHTML = formatReading(pressure);
        updateElement.innerHTML = epochToDateTime(timestamp);
      } else {
        tempElement.innerHTML = 'N/A';
        presElement.innerHTML = 'N/A';
        updateElement.innerHTML = 'N/A';
      }
    });

    // Gauges
    onChildAdded(lastReadingQuery, (snapshot) => {
      const data = snapshot.val();
      console.log('Gauge reading:', data);
      if (data && typeof data === 'object') {
        const { temperature, timestamp } = data;
        gaugeT.value = typeof temperature === 'number' ? temperature : 0;
        updateElement.innerHTML = epochToDateTime(timestamp);
      }
    });

    // Delete Data
    deleteButtonElement.addEventListener('click', (e) => {
      e.preventDefault();
      deleteModalElement.style.display = 'block';
    });

    deleteDataFormElement.addEventListener('submit', (e) => {
      e.preventDefault();
      remove(dbRef);
      deleteModalElement.style.display = 'none';
      // Reset UI after deletion
      tempElement.innerHTML = 'N/A';
      presElement.innerHTML = 'N/A';
      updateElement.innerHTML = 'N/A';
      gaugeT.value = 0;
    });

    // Table
    let lastReadingTimestamp;
    const createTable = () => {
      const tableQuery = query(dbRef, orderByKey(), limitToLast(100));
      let firstRun = true;
      onChildAdded(tableQuery, (snapshot) => {
        const data = snapshot.val();
        console.log('Table reading:', data);
        if (data && typeof data === 'object') {
          const { temperature, pressure, timestamp } = data;
          const content = `
            <tr>
              <td>${epochToDateTime(timestamp)}</td>
              <td>${formatReading(temperature)}</td>
              <td>${formatReading(pressure)}</td>
            </tr>`;
          $('#tbody').prepend(content);
          if (firstRun && timestamp) {
            lastReadingTimestamp = timestamp;
            firstRun = false;
          }
        }
      });
    };

    const appendToTable = async () => {
      const tableQuery = query(dbRef, orderByKey(), limitToLast(100), endAt(String(lastReadingTimestamp)));
      const snapshot = await get(tableQuery);
      const dataList = [];
      snapshot.forEach((child) => {
        const data = child.val();
        console.log('Append table reading:', data);
        if (data && typeof data === 'object') {
          dataList.push(data);
        }
      });
      if (dataList.length > 0) {
        lastReadingTimestamp = dataList[0].timestamp;
        const reversedList = dataList.reverse();
        reversedList.forEach((element, index) => {
          if (index === 0) return; // Skip first reading
          const { temperature, pressure, timestamp } = element;
          const content = `
            <tr>
              <td>${epochToDateTime(timestamp)}</td>
              <td>${formatReading(temperature)}</td>
              <td>${formatReading(pressure)}</td>
            </tr>`;
          $('#tbody').append(content);
        });
      }
    };

    viewDataButtonElement.addEventListener('click', () => {
      tableContainerElement.style.display = 'block';
      viewDataButtonElement.style.display = 'none';
      hideDataButtonElement.style.display = 'inline-block';
      loadDataButtonElement.style.display = 'inline-block';
      createTable();
    });

    loadDataButtonElement.addEventListener('click', appendToTable);

    hideDataButtonElement.addEventListener('click', () => {
      tableContainerElement.style.display = 'none';
      viewDataButtonElement.style.display = 'inline-block';
      hideDataButtonElement.style.display = 'none';
      loadDataButtonElement.style.display = 'none';
    });

    // Initialize charts/range if it doesn't exist
    get(chartRef).then((snapshot) => {
      if (!snapshot.exists()) {
        set(chartRef, 100); // Set default chart range
        console.log('Initialized charts/range to 100');
      }
    });

    // Initialize acControl object if it doesn't exist (use seconds timestamp)
    get(acControlRef).then((snapshot) => {
      if (!snapshot.exists()) {
        const initial = {
          power: false,
          tempUp: false,
          tempDown: false,
          lastUpdated: Math.floor(Date.now() / 1000)
        };
        set(acControlRef, initial).then(() => console.log('Initialized acControl', initial)).catch((e) => console.error('Failed to init acControl', e));
      }
    }).catch((err) => console.error('Error reading acControl', err));

    // Listen for acControl changes and update UI
    onValue(acControlRef, (snapshot) => {
      const val = snapshot.val();
      if (!val) return;
      const { power } = val;
      if (acPowerStatusElement) acPowerStatusElement.textContent = power ? 'ON' : 'OFF';
      if (acPowerBtn) acPowerBtn.textContent = power ? 'Turn OFF' : 'Turn ON';
    }, (err) => console.error('acControl onValue error', err));

    // AC control button handlers
    if (acPowerBtn) {
      acPowerBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
          const snap = await get(acControlRef);
          const cur = snap.exists() ? snap.val() : { power: false };
          const newPower = !cur.power;
          // update only the power field and timestamp (seconds)
          await set(ref(database, `UsersData/${uid}/acControl/power`), newPower);
          await set(ref(database, `UsersData/${uid}/acControl/lastUpdated`), Math.floor(Date.now() / 1000));
        } catch (err) {
          console.error('Failed to toggle AC power', err);
        }
      });
    }

    if (acTempUpBtn) {
      acTempUpBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
          // Pulse tempUp true briefly so the ESP can react
          await set(ref(database, `UsersData/${uid}/acControl/tempUp`), true);
          await set(ref(database, `UsersData/${uid}/acControl/lastUpdated`), Math.floor(Date.now() / 1000));
          setTimeout(() => { set(ref(database, `UsersData/${uid}/acControl/tempUp`), false).catch(console.error); }, 800);
        } catch (err) {
          console.error('Failed to pulse tempUp', err);
        }
      });
    }

    if (acTempDownBtn) {
      acTempDownBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
          await set(ref(database, `UsersData/${uid}/acControl/tempDown`), true);
          await set(ref(database, `UsersData/${uid}/acControl/lastUpdated`), Math.floor(Date.now() / 1000));
          setTimeout(() => { set(ref(database, `UsersData/${uid}/acControl/tempDown`), false).catch(console.error); }, 800);
        } catch (err) {
          console.error('Failed to pulse tempDown', err);
        }
      });
    }
  } else {
    // Toggle UI for logged-out state
    loginElement.style.display = 'block';
    if (signupForm) signupForm.style.display = 'none';
    contentElement.style.display = 'none';
    authBarElement.style.display = 'none';
  }
};

window.setupUI = setupUI; // Exponer setupUI globalmente para que auth.js pueda llamarla

// DOM elements
const loginElement = document.querySelector('#login-form');
const contentElement = document.querySelector('#content-sign-in');
const userDetailsElement = document.querySelector('#user-details');
const authBarElement = document.querySelector('#authentication-bar');
const deleteButtonElement = document.getElementById('delete-button');
const deleteModalElement = document.getElementById('delete-modal');
const deleteDataFormElement = document.querySelector('#delete-data-form');
const viewDataButtonElement = document.getElementById('view-data-button');
const hideDataButtonElement = document.getElementById('hide-data-button');
const tableContainerElement = document.querySelector('#table-container');
const chartsRangeInputElement = document.getElementById('charts-range');
const loadDataButtonElement = document.getElementById('load-data');
const cardsCheckboxElement = document.querySelector('input[name=cards-checkbox]');
const gaugesCheckboxElement = document.querySelector('input[name=gauges-checkbox]');
const chartsCheckboxElement = document.querySelector('input[name=charts-checkbox]');
const cardsReadingsElement = document.querySelector('#cards-div');
const gaugesReadingsElement = document.querySelector('#gauges-div');
const chartsDivElement = document.querySelector('#charts-div');
const tempElement = document.getElementById('temp');
const presElement = document.getElementById('pres');
const updateElement = document.getElementById('lastUpdate');
// AC control DOM elements (added UI in index.html)
const acPowerStatusElement = document.getElementById('ac-power-status');
const acPowerBtn = document.getElementById('ac-power-btn');
const acTempUpBtn = document.getElementById('ac-temp-up-btn');
const acTempDownBtn = document.getElementById('ac-temp-down-btn');

// Chart and Gauge variables
let chartT, chartP;
let gaugeT;

// --- Debug: listener global opcional para comprobar conexión a Realtime Database ---
// Este bloque no altera la lógica principal, solo imprime en consola lo que llega.
// Se ejecuta solo si hay un usuario actual en auth (no forzamos auth aquí).
const debugListenForUser = (uid) => {
  try {
    const debugPath = `UsersData/${uid}/readings`;
    const debugRef = ref(database, debugPath);
    onValue(debugRef, (snapshot) => {
      console.log('[DB DEBUG] onValue for', debugPath, '=>', snapshot.exists() ? snapshot.val() : null);
    }, (error) => {
      console.error('[DB DEBUG] onValue error for', debugPath, error);
    });
  } catch (e) {
    console.error('[DB DEBUG] failed to attach debug listener', e);
  }
};

// Exponer la función de debug para pruebas manuales desde la consola
window.debugListenForUser = debugListenForUser;