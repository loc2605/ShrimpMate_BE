const assert = require('node:assert/strict');
const mqtt = require('mqtt');

const BASE_URL = process.env.SHRIMPMATE_BASE_URL || 'http://127.0.0.1:3000';
const ACCESS_TOKEN = process.env.SHRIMPMATE_TEST_TOKEN;
const FEEDER_UID = process.env.SHRIMPMATE_TEST_FEEDER_UID;
const EXPECTED_POND_ID = process.env.SHRIMPMATE_TEST_POND_ID;
const MQTT_URL = process.env.MQTT_BROKER_URL || 'mqtt://127.0.0.1:1883';
const AI_ENGINE_URL = process.env.AI_ENGINE_URL || 'http://127.0.0.1:8000';
const ALLOW_SIMULATED_FEED = process.env.SHRIMPMATE_ALLOW_SIMULATED_FEED === 'true';
const TEST_FEED_AMOUNT_KG = 0.1;
const TEST_STOP_FEED_AMOUNT_KG = 0.5;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(method, path, body) {
  const response = await fetch(new URL(path, BASE_URL), {
    method,
    headers: {
      Authorization: `Bearer ${ACCESS_TOKEN}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    throw new Error(`${method} ${path} failed with HTTP ${response.status}: ${text}`);
  }
  return { status: response.status, data };
}

function getRows(response) {
  return Array.isArray(response) ? response : response?.data ?? response?.items ?? [];
}

function waitForMessage(messages, predicate, timeoutMs) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const poll = () => {
      const match = messages.find(predicate);
      if (match) return resolve(match);
      if (Date.now() - startedAt >= timeoutMs) {
        return reject(new Error(`Timed out waiting for MQTT message after ${timeoutMs} ms`));
      }
      setTimeout(poll, 100);
    };
    poll();
  });
}

function telemetryBody(testCaseId, values) {
  return {
    ...values,
    measuredAt: new Date().toISOString(),
    rawData: {
      rainMm: 0,
      waterChangeM3: 0,
      testCaseId,
    },
  };
}

async function main() {
  assert.ok(ACCESS_TOKEN, 'Set SHRIMPMATE_TEST_TOKEN to a valid access token.');
  assert.ok(FEEDER_UID, 'Set SHRIMPMATE_TEST_FEEDER_UID to the simulator UID.');

  const devicesResponse = await request('GET', '/devices');
  const device = getRows(devicesResponse.data).find((item) => item.deviceUid === FEEDER_UID);
  assert.ok(device, `No registered device found for UID ${FEEDER_UID}.`);
  assert.equal(device.type, 'feeder', `${FEEDER_UID} is not registered as a feeder.`);

  const pondId = EXPECTED_POND_ID || device.pondId;
  assert.ok(pondId, `No pond is assigned to feeder ${FEEDER_UID}.`);
  assert.equal(device.pondId, pondId, 'The feeder must be assigned to the selected pond.');
  assert.equal(device.status, 'online', `Feeder ${FEEDER_UID} is not online.`);
  assert.notEqual(device.mode, 'emergency_stop', 'Feeder is in emergency-stop mode.');

  const seasonsResponse = await request('GET', `/ponds/${pondId}/crop-seasons`);
  assert.ok(
    getRows(seasonsResponse.data).some((season) => season.status === 'active'),
    `Pond ${pondId} has no active crop season.`,
  );

  const telemetryTopic = `shrimpmate/telemetry/${FEEDER_UID}`;
  const commandTopic = `shrimpmate/devices/${FEEDER_UID}/feeder/command`;
  const statusTopic = `shrimpmate/devices/${FEEDER_UID}/feeder/status`;
  const messages = [];
  const client = mqtt.connect(MQTT_URL, { connectTimeout: 5000, reconnectPeriod: 0 });
  let restoreTelemetry = false;
  let stopRecordId;
  let stopCleanupRequired = false;
  let stopConfirmed = false;

  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('MQTT connection timed out.')), 7000);
      client.once('connect', () => {
        clearTimeout(timeout);
        resolve();
      });
      client.once('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
    });

    client.on('message', (topic, message) => {
      try {
        messages.push({ topic, payload: JSON.parse(message.toString()) });
      } catch {
        messages.push({ topic, payload: message.toString() });
      }
    });
    await new Promise((resolve, reject) => {
      client.subscribe([telemetryTopic, commandTopic, statusTopic], (error) =>
        error ? reject(error) : resolve(),
      );
    });

    const historyBefore = await request(
      'GET',
      `/ponds/${pondId}/telemetry/history?limit=1&page=1`,
    );
    const telemetryMessage = await waitForMessage(
      messages,
      (message) => message.topic === telemetryTopic && message.payload.deviceUid === FEEDER_UID,
      20000,
    );
    assert.ok(Number.isFinite(Number(telemetryMessage.payload.tanMgL)), 'Simulator did not send tanMgL.');
    assert.ok(
      Number.isFinite(Number(telemetryMessage.payload.ammoniaMgL)),
      'Simulator did not send ammoniaMgL.',
    );

    const historyAfter = await request(
      'GET',
      `/ponds/${pondId}/telemetry/history?limit=1&page=1`,
    );
    assert.ok(
      historyAfter.data.total > historyBefore.data.total,
      'MQTT telemetry was received, but no new telemetry row was stored by the backend.',
    );
    const latestTelemetry = await request('GET', `/ponds/${pondId}/telemetry/latest`);
    assert.equal(
      latestTelemetry.data.device?.deviceUid,
      FEEDER_UID,
      'Latest telemetry is not linked to the simulator feeder.',
    );
    for (const field of [
      'ph',
      'dissolvedOxygenMgL',
      'temperatureC',
      'salinityPpt',
      'ammoniaMgL',
      'tanMgL',
      'turbidityNtu',
    ]) {
      assert.ok(
        Number.isFinite(Number(latestTelemetry.data[field])),
        `Latest telemetry is missing water parameter ${field}.`,
      );
    }
    for (const field of [
      'airTemperatureC',
      'humidityPercent',
      'rainMm',
      'waterChangeM3',
      'batteryLevel',
    ]) {
      assert.ok(
        Number.isFinite(Number(latestTelemetry.data.rawData?.[field])),
        `Latest telemetry is missing raw parameter ${field}.`,
      );
    }
    console.log(
      `IOT PASS: MQTT telemetry stored; measuredAt=${telemetryMessage.payload.measuredAt}; ` +
        `NH3=${telemetryMessage.payload.ammoniaMgL}; TAN=${telemetryMessage.payload.tanMgL}; ` +
        'latest contains all water and raw sensor parameters.',
    );
    const historyQuery = new URLSearchParams({
      deviceId: device.id,
      startDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      endDate: new Date(Date.now() + 60 * 1000).toISOString(),
      limit: '10',
      page: '1',
    });
    const filteredHistory = await request(
      'GET',
      `/ponds/${pondId}/telemetry/history?${historyQuery}`,
    );
    assert.ok(
      getRows(filteredHistory.data).some((reading) => reading.deviceId === device.id),
      'Telemetry history did not return samples for the selected simulator device.',
    );

    const aiHealthResponse = await fetch(new URL('/health', AI_ENGINE_URL));
    assert.equal(aiHealthResponse.status, 200, 'AI service health endpoint is unavailable.');
    const aiHealth = await aiHealthResponse.json();
    assert.equal(aiHealth.status, 'healthy', 'AI service is not healthy.');
    assert.equal(aiHealth.modelsLoaded?.xgboost, true, 'XGBoost model is not loaded.');

    const prediction = await request('POST', `/ponds/${pondId}/ai/predict-feed`, {});
    assert.ok(Number.isFinite(Number(prediction.data.predictedFeedAmountKg)));
    assert.ok(
      !String(prediction.data.modelName).toLowerCase().includes('heuristic'),
      'Prediction used the heuristic fallback instead of the live AI model.',
    );
    console.log(
      `AI PASS: model=${prediction.data.modelName}; ` +
        `predictedKg=${prediction.data.predictedFeedAmountKg}; safety=${prediction.data.safetyDecision}`,
    );

    const blockTestId = `e2e-block-${Date.now()}`;
    restoreTelemetry = true;
    const badTelemetry = await request(
      'POST',
      `/ponds/${pondId}/telemetry`,
      telemetryBody(blockTestId, {
        ph: 6.1,
        dissolvedOxygenMgL: 2.8,
        temperatureC: 28.5,
        salinityPpt: 18.5,
        ammoniaMgL: 0.02,
        tanMgL: 0.2,
        turbidityNtu: 12,
      }),
    );
    assert.ok(badTelemetry.data.violationsCount > 0, 'Unsafe telemetry produced no violations.');

    const latestBeforeEvaluation = await request('GET', `/ponds/${pondId}/telemetry/latest`);
    assert.equal(
      latestBeforeEvaluation.data.rawData?.testCaseId,
      blockTestId,
      'A newer simulator sample replaced the unsafe test reading; aborting before feed request.',
    );

    const evaluation = await request(
      'POST',
      `/ponds/${pondId}/safety-rules/evaluate`,
      { deviceId: device.id, requestedAmountKg: TEST_FEED_AMOUNT_KG },
    );
    assert.equal(
      String(evaluation.data.decision).toLowerCase(),
      'blocked',
      'Safety evaluation did not block the unsafe test sample.',
    );

    const latestBeforeBlockedFeed = await request('GET', `/ponds/${pondId}/telemetry/latest`);
    assert.equal(
      latestBeforeBlockedFeed.data.rawData?.testCaseId,
      blockTestId,
      'Unsafe test reading was replaced before the blocked-feed request; aborting safely.',
    );

    const blockedFeed = await request('POST', `/ponds/${pondId}/feeding-records`, {
      requestedAmountKg: TEST_FEED_AMOUNT_KG,
      source: 'manual',
      deviceId: device.id,
    });
    assert.equal(String(blockedFeed.data.safetyDecision).toLowerCase(), 'blocked');
    assert.equal(String(blockedFeed.data.status).toLowerCase(), 'stopped');
    assert.equal(Number(blockedFeed.data.actualAmountKg), 0);
    await wait(500);
    assert.ok(
      !messages.some(
        (message) =>
          message.topic === commandTopic && message.payload.recordId === blockedFeed.data.id,
      ),
      'A FEED command was published for a safety-blocked record.',
    );
    const alertResponse = await request(
      'GET',
      `/ponds/${pondId}/alerts?limit=20&page=1`,
    );
    assert.ok(
      getRows(alertResponse.data).some((alert) => alert.type === 'FEEDING_SAFETY_BLOCKED'),
      'The safety-blocked feed did not create its alert.',
    );
    console.log(
      `BLOCK PASS: record=${blockedFeed.data.id}; status=stopped; ` +
        'actualKg=0; alert=present; matching MQTT FEED command=none.',
    );

    const goodTestId = `e2e-restore-${Date.now()}`;
    await request(
      'POST',
      `/ponds/${pondId}/telemetry`,
      telemetryBody(goodTestId, {
        ph: 7.8,
        dissolvedOxygenMgL: 6.8,
        temperatureC: 28.5,
        salinityPpt: 18.5,
        ammoniaMgL: 0.02,
        tanMgL: 0.2,
        turbidityNtu: 12,
      }),
    );
    restoreTelemetry = false;

    if (!ALLOW_SIMULATED_FEED) {
      console.log(
        'SAFE FEED SKIPPED: set SHRIMPMATE_ALLOW_SIMULATED_FEED=true only when this UID is a simulator.',
      );
      return;
    }

    const safeEvaluation = await request(
      'POST',
      `/ponds/${pondId}/safety-rules/evaluate`,
      { deviceId: device.id, requestedAmountKg: TEST_FEED_AMOUNT_KG },
    );
    assert.notEqual(String(safeEvaluation.data.decision).toLowerCase(), 'blocked');

    const allowedFeed = await request('POST', `/ponds/${pondId}/feeding-records`, {
      requestedAmountKg: TEST_FEED_AMOUNT_KG,
      source: 'manual',
      deviceId: device.id,
    });
    assert.notEqual(String(allowedFeed.data.safetyDecision).toLowerCase(), 'blocked');

    const feedCommand = await waitForMessage(
      messages,
      (message) =>
        message.topic === commandTopic && message.payload.recordId === allowedFeed.data.id,
      5000,
    );
    const expectedFeedAmount =
      String(allowedFeed.data.safetyDecision).toLowerCase() === 'adjusted'
        ? Number(allowedFeed.data.actualAmountKg)
        : TEST_FEED_AMOUNT_KG;
    assert.equal(feedCommand.payload.command, 'FEED');
    assert.equal(Number(feedCommand.payload.feedAmountKg), expectedFeedAmount);

    const feedStatus = await waitForMessage(
      messages,
      (message) =>
        message.topic === statusTopic &&
        message.payload.recordId === allowedFeed.data.id &&
        message.payload.status === 'completed',
      20000,
    );
    assert.equal(Number(feedStatus.payload.actualAmountKg), expectedFeedAmount);
    const recordsResponse = await request('GET', `/ponds/${pondId}/feeding-records`);
    const finalRecord = getRows(recordsResponse.data).find(
      (record) => record.id === allowedFeed.data.id,
    );
    assert.equal(String(finalRecord?.status).toLowerCase(), 'completed');
    assert.equal(Number(finalRecord?.actualAmountKg), TEST_FEED_AMOUNT_KG);
    console.log(
      `FEED PASS: record=${allowedFeed.data.id}; command=FEED; ` +
        `simulatorStatus=completed; actualKg=${feedStatus.payload.actualAmountKg}`,
    );

    const stopFeed = await request('POST', `/ponds/${pondId}/feeding-records`, {
      requestedAmountKg: TEST_STOP_FEED_AMOUNT_KG,
      source: 'manual',
      deviceId: device.id,
    });
    stopRecordId = stopFeed.data.id;
    stopCleanupRequired = true;
    assert.notEqual(String(stopFeed.data.safetyDecision).toLowerCase(), 'blocked');
    assert.equal(String(stopFeed.data.status).toLowerCase(), 'running');

    const stopFeedCommand = await waitForMessage(
      messages,
      (message) =>
        message.topic === commandTopic &&
        message.payload.recordId === stopRecordId &&
        message.payload.command === 'FEED',
      5000,
    );
    const expectedStopFeedAmount =
      String(stopFeed.data.safetyDecision).toLowerCase() === 'adjusted'
        ? Number(stopFeed.data.actualAmountKg)
        : TEST_STOP_FEED_AMOUNT_KG;
    assert.equal(Number(stopFeedCommand.payload.feedAmountKg), expectedStopFeedAmount);

    await wait(750);
    messages.length = 0;
    const stopRequestedAt = Date.now();
    const emergencyStop = await request('POST', `/devices/${device.id}/emergency-stop`);
    assert.equal(emergencyStop.data.mode, 'emergency_stop');

    const stopCommand = await waitForMessage(
      messages,
      (message) =>
        message.topic === commandTopic &&
        message.payload.command === 'STOP' &&
        Date.parse(message.payload.timestamp) >= stopRequestedAt - 1000,
      5000,
    );
    assert.equal(stopCommand.payload.command, 'STOP');

    const stoppedStatus = await waitForMessage(
      messages,
      (message) =>
        message.topic === statusTopic &&
        message.payload.recordId === stopRecordId &&
        message.payload.status === 'stopped',
      10000,
    );
    stopConfirmed = true;
    assert.ok(
      Number(stoppedStatus.payload.actualAmountKg) > 0 &&
        Number(stoppedStatus.payload.actualAmountKg) <= expectedStopFeedAmount,
      'Stopped amount must be positive and no greater than the allowed command amount.',
    );

    const stoppedRecordsResponse = await request(
      'GET',
      `/ponds/${pondId}/feeding-records`,
    );
    const stoppedRecord = getRows(stoppedRecordsResponse.data).find(
      (record) => record.id === stopRecordId,
    );
    assert.equal(String(stoppedRecord?.status).toLowerCase(), 'stopped');
    assert.ok(
      Number(stoppedRecord?.actualAmountKg) > 0,
      'Backend did not persist the simulator-reported partial feeding amount.',
    );
    console.log(
      `E-STOP PASS: record=${stopRecordId}; command=STOP; ` +
        `simulatorStatus=stopped; actualKg=${stoppedStatus.payload.actualAmountKg}.`,
    );

    const restoredDevice = await request('PATCH', `/devices/${device.id}`, {
      mode: 'automatic',
    });
    assert.equal(restoredDevice.data.mode, 'automatic');
    stopCleanupRequired = false;
    console.log('E-STOP CLEANUP: feeder mode restored to automatic after stop confirmation.');
  } finally {
    if (stopCleanupRequired) {
      try {
        if (!stopConfirmed && stopRecordId) {
          await request('POST', `/devices/${device.id}/emergency-stop`);
          await waitForMessage(
            messages,
            (message) =>
              message.topic === statusTopic &&
              message.payload.recordId === stopRecordId &&
              message.payload.status === 'stopped',
            10000,
          );
          stopConfirmed = true;
        }
        if (stopConfirmed) {
          await request('PATCH', `/devices/${device.id}`, { mode: 'automatic' });
          console.log('CLEANUP: feeder stopped and mode restored to automatic.');
        } else {
          console.error(
            'E-STOP CLEANUP ERROR: simulator stop was not confirmed; feeder remains in emergency-stop mode.',
          );
          process.exitCode = 1;
        }
      } catch (error) {
        console.error(`E-STOP CLEANUP ERROR: ${error.message}`);
        process.exitCode = 1;
      }
    }
    if (restoreTelemetry) {
      try {
        await request(
          'POST',
          `/ponds/${pondId}/telemetry`,
          telemetryBody(`e2e-cleanup-${Date.now()}`, {
            ph: 7.8,
            dissolvedOxygenMgL: 6.8,
            temperatureC: 28.5,
            salinityPpt: 18.5,
            ammoniaMgL: 0.02,
            tanMgL: 0.2,
            turbidityNtu: 12,
          }),
        );
        console.log('CLEANUP: wrote a fresh safe telemetry sample; no historical rows were deleted.');
      } catch (error) {
        console.error(`CLEANUP ERROR: ${error.message}`);
        process.exitCode = 1;
      }
    }
    client.end();
  }
}

main().catch((error) => {
  console.error(`E2E TEST FAILED: ${error.message}`);
  process.exitCode = 1;
});
