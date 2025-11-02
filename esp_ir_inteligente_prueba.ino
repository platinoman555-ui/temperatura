#include <WiFi.h>
#include <Firebase_ESP_Client.h>
#include <Wire.h>
#include <Adafruit_Sensor.h>
#include <Adafruit_BMP280.h>

// --- LIBRERÍAS IR (EMISOR Y RECEPTOR) ---
#include <IRremoteESP8266.h>
#include <IRsend.h>
#include <IRrecv.h>
#include <IRutils.h>

#include <addons/TokenHelper.h>
#include <time.h>

// --- Configuración WiFi y Firebase (Tus datos) ---
#define WIFI_SSID "SHAW-E8E6A5"
#define WIFI_PASSWORD "0N36X8MSZ7C9"
#define API_KEY "AIzaSyBQ73GnOApmZ7XBi5Mdj2RjOj0vzrxFU7k"
#define DATABASE_URL "https://domotica-foda-default-rtdb.firebaseio.com/"
#define USER_EMAIL "fodadomotica@gmail.com"
#define USER_PASSWORD "FODA1234"

// --- Configuración NTP ---
const char* ntpServer = "pool.ntp.org";
const long gmtOffset_sec = -18000;
const int daylightOffset_sec = 0;

// --- Pines ---
#define I2C_SDA 21
#define I2C_SCL 22
#define IR_SEND_PIN 4      // Pin para ENVIAR IR
const uint16_t kRecvPin = 15; // Pin para RECIBIR IR (ajústalo al tuyo)

// --- OBJETOS IR ---
IRsend irsend(IR_SEND_PIN); // Objeto Emisor
IRrecv irrecv(kRecvPin);  // Objeto Receptor
decode_results results;   // Almacena resultados de recepción

// --- Objetos globales ---
FirebaseData fbdo;
FirebaseAuth auth;
FirebaseConfig config;
Adafruit_BMP280 bmp;

// --- Rutas de Firebase ---
String uid; // Se rellenará después de la autenticación
String databasePath;
String acPath;
String acStatusPath;
String acLearningPath; // NUEVA: Para saber qué botón aprender
String acLearnedCodesPath; // NUEVA: Para guardar los códigos aprendidos

bool prevPower = false, prevTempUp = false, prevTempDown = false;
int acSetpoint = 24;

// --- NUEVA: Variable de estado para el modo aprendizaje ---
String currentLearningMode = ""; // Ej: "powerOn", "powerOff", "tempUp"


void scanI2C() {
  byte error, address;
  int nDevices = 0;
  Serial.println("\nEscaneando bus I2C...");
  for(address = 1; address < 127; address++ ) {
    Wire.beginTransmission(address);
    error = Wire.endTransmission();
    if (error == 0) {
      Serial.print("Dispositivo I2C encontrado en dirección 0x");
      if (address < 16) Serial.print("0");
      Serial.println(address, HEX);
      nDevices++;
    }
  }
  if (nDevices == 0) {
    Serial.println("No se encontraron dispositivos I2C\n");
  } else {
    Serial.println("Escaneo I2C completado, dispositivos encontrados: " + String(nDevices) + "\n");
  }
}
bool initBMP280() {
  Serial.println("Inicializando BMP280...");
  if (bmp.begin(0x76)) {
    Serial.println("BMP280 encontrado en dirección 0x76!");
    return true;
  }
  Serial.println("No encontrado en 0x76, probando 0x77...");
  if (bmp.begin(0x77)) {
    Serial.println("BMP280 encontrado en dirección 0x77!");
    return true;
  }
  Serial.println("ERROR: BMP280 no encontrado!");
  return false;
}

void setup() {
  Serial.begin(115200);
  Serial.println("\nIniciando...");
  Wire.begin(I2C_SDA, I2C_SCL);
  delay(1000);
  scanI2C();
  if (!initBMP280()) {
    Serial.println("Error fatal: BMP280 no responde!");
    // ... (Mensajes de error) ...
  } else {
    bmp.setSampling(Adafruit_BMP280::MODE_NORMAL,
                    Adafruit_BMP280::SAMPLING_X2,
                    Adafruit_BMP280::SAMPLING_X16,
                    Adafruit_BMP280::FILTER_X16,
                    Adafruit_BMP280::STANDBY_MS_500);
  }
  Serial.print("Conectando a WiFi");
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    Serial.print(".");
    delay(500);
  }
  Serial.println("\nWiFi conectado!");
  Serial.println("IP: " + WiFi.localIP().toString());
  configTime(gmtOffset_sec, daylightOffset_sec, ntpServer);
  Serial.println("NTP configurado");

  // --- INICIAR EMISOR Y RECEPTOR IR ---
  irsend.begin();
  Serial.println("Emisor IR iniciado en GPIO" + String(IR_SEND_PIN));
  irrecv.enableIRIn(); // Inicia el receptor IR
  Serial.println("Receptor IR iniciado en GPIO" + String(kRecvPin));

  config.api_key = API_KEY;
  config.database_url = DATABASE_URL;
  auth.user.email = USER_EMAIL;
  auth.user.password = USER_PASSWORD;
  Serial.println("Conectando a Firebase...");
  Firebase.begin(&config, &auth);
  Firebase.reconnectWiFi(true);
  Serial.println("Esperando autenticación...");
  while (Firebase.ready() == false) {
    Serial.print(".");
    delay(100);
  }
  Serial.println("\nFirebase conectado!");
  
  // --- Definir todas las rutas de Firebase ---
  uid = String(auth.token.uid.c_str());
  Serial.println("UID: " + uid);
  databasePath = "/UsersData/" + uid + "/readings";
  acPath = "/UsersData/" + uid + "/acControl";
  acStatusPath = "/UsersData/" + uid + "/acStatus";
  acLearningPath = "/UsersData/" + uid + "/acControl/learningMode"; // Ruta para activar el aprendizaje
  acLearnedCodesPath = "/UsersData/" + uid + "/acLearnedCodes";     // Ruta donde se guardan los códigos
  
  Firebase.RTDB.setInt(&fbdo, acStatusPath + "/temperatureSetpoint", acSetpoint);
  Serial.println("Setup completado!");
}

// --- NUEVA FUNCIÓN: Enviar un código aprendido desde Firebase ---
void sendLearnedCode(String codeName) {
  Serial.println("Intentando enviar código aprendido: " + codeName);
  String path = acLearnedCodesPath + "/" + codeName;
  
  String rawDataString = "";
  int rawLength = 0;
  int freq = 38; // Frecuencia en kHz. 38 es el más común.

  // 1. Obtener el string de datos raw
  if (!Firebase.RTDB.getString(&fbdo, path + "/rawData")) {
    Serial.println("Error: No se pudo obtener rawData para " + codeName);
    Serial.println("Ruta: " + path + "/rawData");
    Serial.println("Asegúrate de haber 'aprendido' este botón primero.");
    return;
  }
  rawDataString = fbdo.to<String>();

  // 2. Obtener la longitud del array
  if (!Firebase.RTDB.getInt(&fbdo, path + "/length")) {
    Serial.println("Error: No se pudo obtener la longitud (length) para " + codeName);
    return;
  }
  rawLength = fbdo.to<int>();

  // 3. Obtener la frecuencia (opcional, por si la guardamos)
  if (Firebase.RTDB.getInt(&fbdo, path + "/freq")) {
    freq = fbdo.to<int>();
  }
  
  if (rawLength == 0 || rawDataString.length() == 0) {
    Serial.println("Error: Código aprendido inválido o vacío.");
    return;
  }

  // 4. Convertir el String "123,456,789" de nuevo a un array uint16_t[]
  uint16_t* learnedRawData = new uint16_t[rawLength];
  int str_index = 0;
  int arr_index = 0;
  String temp_str = "";

  while (str_index < rawDataString.length() && arr_index < rawLength) {
    char c = rawDataString.charAt(str_index);
    if (c == ',') {
      learnedRawData[arr_index] = temp_str.toInt();
      arr_index++;
      temp_str = "";
    } else {
      temp_str += c;
    }
    str_index++;
  }
  // Añadir el último valor
  if (arr_index < rawLength) {
    learnedRawData[arr_index] = temp_str.toInt();
  }

  // 5. Enviar el código IR
  Serial.printf("Enviando IR (aprendido) [Longitud: %d, Freq: %d kHz]: %s\n", rawLength, freq, codeName.c_str());
  irsend.sendRaw(learnedRawData, rawLength, freq);
  
  // 6. ¡¡MUY IMPORTANTE: Liberar la memoria!!
  delete[] learnedRawData;
}


// --- MODIFICADA: Ahora usa sendLearnedCode() ---
void pollACControlAndAct() {
  bool power = false, tempUp = false, tempDown = false;
  if (Firebase.RTDB.getBool(&fbdo, acPath + "/power")) power = fbdo.to<bool>();
  if (Firebase.RTDB.getBool(&fbdo, acPath + "/tempUp")) tempUp = fbdo.to<bool>();
  if (Firebase.RTDB.getBool(&fbdo, acPath + "/tempDown")) tempDown = fbdo.to<bool>();

  // Ignora los botones si estamos en modo aprendizaje
  if (currentLearningMode != "") {
    prevPower = power;
    prevTempUp = tempUp;
    prevTempDown = tempDown;
    return;
  }

  if (power != prevPower) {
    // Para aprender, necesitas 2 botones: uno para encender, uno para apagar
    // Asumiremos que tu App los guarda como "powerOn" y "powerOff"
    if (power) {
      sendLearnedCode("powerOn");
    } else {
      sendLearnedCode("powerOff");
    }
    prevPower = power;
    time_t now; time(&now);
    Firebase.RTDB.setInt(&fbdo, acPath + "/lastUpdated", now);
  }

  if (tempUp && !prevTempUp) {
    sendLearnedCode("tempUp");
    prevTempUp = true;
    acSetpoint++;
    Firebase.RTDB.setInt(&fbdo, acStatusPath + "/temperatureSetpoint", acSetpoint);
    time_t now; time(&now);
    Firebase.RTDB.setInt(&fbdo, acPath + "/lastUpdated", now);
  } else if (!tempUp) prevTempUp = false;

  if (tempDown && !prevTempDown) {
    sendLearnedCode("tempDown");
    prevTempDown = true;
    acSetpoint--;
    Firebase.RTDB.setInt(&fbdo, acStatusPath + "/temperatureSetpoint", acSetpoint);
    time_t now; time(&now);
    Firebase.RTDB.setInt(&fbdo, acPath + "/lastUpdated", now);
  } else if (!tempDown) prevTempDown = false;
}

// --- NUEVA FUNCIÓN: Revisa si la App activó el modo aprendizaje ---
void pollLearningMode() {
  String learningCommand = "";
  if (Firebase.RTDB.getString(&fbdo, acLearningPath)) {
    learningCommand = fbdo.to<String>();
  }

  if (learningCommand != "" && learningCommand != currentLearningMode) {
    currentLearningMode = learningCommand;
    Serial.println("***********************************************");
    Serial.println("MODO APRENDIZAJE ACTIVADO");
    Serial.println("Esperando señal para el botón: " + currentLearningMode);
    Serial.println("Apunta el control remoto al sensor (Pin " + String(kRecvPin) + ") y presiona el botón...");
    Serial.println("***********************************************");
  } else if (learningCommand == "" && currentLearningMode != "") {
    Serial.println("Modo aprendizaje cancelado desde Firebase.");
    currentLearningMode = "";
  }
}

// --- NUEVA FUNCIÓN: Escucha y guarda un código IR si está en modo aprendizaje ---
void handleIRLearning() {
  // Si no estamos en modo aprendizaje, no hagas nada.
  if (currentLearningMode == "") {
    return;
  }

  // Si estamos en modo aprendizaje, revisa si se recibió un código
  if (irrecv.decode(&results)) {
    Serial.println("¡CÓDIGO RECIBIDO!");
    
    // 1. Obtener el array de datos "raw"
    uint16_t *raw_array = resultToRawArray(&results);
    uint16_t raw_len = getCorrectedRawLength(&results);

    // 2. Convertir el array (ej: [9058, 4530, 550]) a un String (ej: "9058,4530,550")
    String rawDataString = "";
    for (int i = 0; i < raw_len; i++) {
      rawDataString += String(raw_array[i]);
      if (i < raw_len - 1) {
        rawDataString += ","; // Usar coma como separador
      }
    }

    // 3. Liberar la memoria del array temporal
    delete[] raw_array;

    // 4. Preparar la ruta de guardado en Firebase
    String path = acLearnedCodesPath + "/" + currentLearningMode;
    
    Serial.println("Guardando en Firebase en la ruta: " + path);

    // 5. Guardar los datos en Firebase
    bool ok1 = Firebase.RTDB.setString(&fbdo, path + "/rawData", rawDataString);
    bool ok2 = Firebase.RTDB.setInt(&fbdo, path + "/length", raw_len);
    bool ok3 = Firebase.RTDB.setInt(&fbdo, path + "/freq", 38); // Guardamos 38kHz por defecto.
    bool ok4 = Firebase.RTDB.setString(&fbdo, path + "/protocol", typeToString(results.decode_type)); // Guardamos el protocolo (ej: "NEC") como referencia

    if (ok1 && ok2 && ok3) {
      Serial.println("¡ÉXITO! Código para '" + currentLearningMode + "' aprendido y guardado.");
      Serial.println("Protocolo detectado: " + typeToString(results.decode_type));
      Serial.println("Longitud: " + String(raw_len));
    } else {
      Serial.println("ERROR: No se pudo guardar el código en Firebase.");
      Serial.println(fbdo.errorReason());
    }

    // 6. Salir del modo aprendizaje
    currentLearningMode = "";
    
    // 7. Limpiar la bandera en Firebase para que la App sepa que terminamos
    Firebase.RTDB.setString(&fbdo, acLearningPath, "");

    // 8. Preparar el receptor para la siguiente señal (muy importante)
    irrecv.resume();
  }
}


void loop() {
  static unsigned long lastSend = 0, lastPoll = 0, lastLearnPoll = 0;
  unsigned long currentMillis = millis();

  // --- TAREA 1: Revisar si la App quiere que aprendamos un código ---
  // (Revisamos cada 1 segundo)
  if (currentMillis - lastLearnPoll > 1000) {
    lastLearnPoll = currentMillis;
    pollLearningMode();
  }

  // --- TAREA 2: Si estamos en modo aprendizaje, escuchar ---
  handleIRLearning(); // Esta función se ejecuta rápido si no está en modo aprendizaje

  // --- TAREA 3: Enviar lecturas del sensor (tu código original) ---
  if (currentMillis - lastSend > 900000) { // 15 minutos
    lastSend = currentMillis;
    
    float temperature = -999, pressure = -999;
    bool sensorOk = false;
    temperature = bmp.readTemperature();
    pressure = bmp.readPressure() / 100.0;
    
    if (temperature > -100 && pressure > 0) { // Una comprobación más robusta
      sensorOk = true;
      Serial.printf("Temp: %.2f°C, Presión: %.2f hPa\n", temperature, pressure);
    } else {
      Serial.println("Error leyendo BMP280");
      // Intenta reiniciar el sensor si falla
      if (!initBMP280()) {
         Serial.println("Fallo al reiniciar BMP280");
      }
    }
    
    if (sensorOk) {
      FirebaseJson json;
      time_t now; time(&now);
      json.set("temperature", temperature);
      json.set("pressure", pressure);
      json.set("timestamp", now);
      if (Firebase.RTDB.setJSON(&fbdo, databasePath + "/" + String(now), &json)) {
        Serial.println("Datos enviados OK");
      } else {
        Serial.println("Error enviando datos: " + fbdo.errorReason());
      }
    }
  }

  // --- TAREA 4: Verificar comandos AC (tu código original) ---
  // (Revisamos cada 500ms)
  if (currentMillis - lastPoll > 500) {
    lastPoll = currentMillis;
    pollACControlAndAct(); // Esta función ahora usa los códigos aprendidos
  }

  delay(10);
}