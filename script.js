
    (function () {
      const pageSize = 25;
      const fileInput = document.getElementById("file-input");
      const chooseButton = document.getElementById("choose-file");
      const replaceButton = document.getElementById("replace-file");
      const dropZone = document.getElementById("drop-zone");
      const fileActions = document.getElementById("file-actions");
      const notice = document.getElementById("notice");
      const noticeMessage = document.getElementById("notice-message");
      const noticeSpinner = document.getElementById("notice-spinner");
      const sheetSelect = document.getElementById("sheet-select");
      const searchInput = document.getElementById("search-input");
      const searchButton = document.getElementById("search-button");
      const tableHead = document.getElementById("table-head");
      const tableBody = document.getElementById("table-body");
      const emptyState = document.getElementById("empty-state");
      const tableScroll = document.getElementById("table-scroll");
      const pagination = document.getElementById("pagination");
      const entryForm = document.getElementById("entry-form");
      const entryDate = document.getElementById("entry-date");
      const entryPhone = document.getElementById("entry-phone");
      const entryIccd = document.getElementById("entry-iccd");
      const entryTagging = document.getElementById("entry-tagging");
      const saveEntryButton = document.getElementById("save-entry");
      const cancelEditButton = document.getElementById("cancel-edit");
      const deleteConfirmDialog = document.getElementById("delete-confirm");
      const deleteDetail = document.getElementById("delete-detail");
      const cancelDeleteButton = document.getElementById("cancel-delete");
      const confirmDeleteButton = document.getElementById("confirm-delete");
      const scanner = document.getElementById("scanner");
      const scannerVideo = document.getElementById("scanner-video");
      const scannerOverlay = document.getElementById("scanner-overlay");
      const scannerTorchButton = document.getElementById("scanner-torch");
      const scannerSwitchButton = document.getElementById("scanner-switch");
      const scannerZoom = document.getElementById("scanner-zoom");
      const scannerZoomWrap = document.getElementById("scanner-zoom-wrap");
      const scanStatus = document.getElementById("scan-status");
      const scannerDescription = document.getElementById("scanner-description");
      const scanButton = document.getElementById("scan-barcode");
      const iccdScanButton = document.getElementById("scan-iccd-barcode");
      const stopScanButton = document.getElementById("stop-scan");
      const createTemplateButton = document.getElementById("create-template");
      let workbook = null;
      let fileHandle = null;
      let rows = [];
      let rowIndexes = [];
      let currentHeaders = [];
      let editingRecord = null;
      let isWriting = false;
      let pendingDeleteRecord = null;
      let deleteTrigger = null;
      let currentPage = 1;
      let appliedSearchQuery = "";
      let cameraStream = null;
      let scannerControls = null;
      let barcodeReader = null;
      let activeScanInput = null;
      let activeScanButton = null;
      let scannerGeneration = 0;
      let scannerFocusInterval = null;
      let scannerFocusRequestPending = false;
      let scannerTorchEnabled = false;
      let scannerFacingMode = "environment";

      function todayAsInputValue() {
        const today = new Date();
        return today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") +
          "-" + String(today.getDate()).padStart(2, "0");
      }

      entryDate.value = todayAsInputValue();

      function showNotice(message, isError, isLoading) {
        notice.classList.toggle("error", Boolean(isError));
        notice.classList.toggle("loading", Boolean(isLoading));
        noticeMessage.textContent = message;
        noticeSpinner.hidden = !isLoading;
        notice.querySelector("svg").hidden = Boolean(isLoading);
      }

      function stopScanner() {
        const shouldRestoreFocus = !scanner.hidden;
        scannerGeneration += 1;
        if (overlayFrame) {
          window.cancelAnimationFrame(overlayFrame);
          overlayFrame = null;
        }
        clearScannerOverlay();
        window.removeEventListener("resize", syncScannerOverlaySize);
        if (nativeScannerFrame) {
          window.cancelAnimationFrame(nativeScannerFrame);
          nativeScannerFrame = null;
        }
        if (wasmScannerFrame) {
          window.clearTimeout(wasmScannerFrame);
          wasmScannerFrame = null;
        }
        if (scannerFocusInterval) {
          clearInterval(scannerFocusInterval);
          scannerFocusInterval = null;
        }
        scannerFocusRequestPending = false;
        if (scannerControls) {
          scannerControls.stop();
          scannerControls = null;
        }
        if (cameraStream) {
          cameraStream.getTracks().forEach(function (track) { track.stop(); });
          cameraStream = null;
        }
        scannerVideo.pause();
        scannerVideo.srcObject = null;
        scanner.hidden = true;
        document.body.classList.remove("camera-open");
        barcodeReader = null;
        scannerTorchEnabled = false;
        scannerTorchButton.setAttribute("aria-pressed", "false");
        scannerTorchButton.disabled = true;
        scannerTorchButton.querySelector("span").textContent = "Senter tidak tersedia";
        activeScanInput = null;
        const buttonToRestoreFocus = activeScanButton;
        activeScanButton = null;
        if (shouldRestoreFocus && buttonToRestoreFocus) buttonToRestoreFocus.focus();
      }

      function validatePhoneNumber() {
        const value = entryPhone.value.trim();
        entryPhone.setCustomValidity(value && !/^[0-9+().\s-]{7,20}$/.test(value)
          ? "Masukkan 7–20 karakter angka atau format nomor telepon yang valid."
          : "");
      }

      function configureScannerTorch() {
        const videoTrack = cameraStream && cameraStream.getVideoTracks()[0];
        if (!videoTrack || videoTrack.readyState !== "live") {
          scannerTorchButton.disabled = true;
          scannerTorchButton.querySelector("span").textContent = "Senter tidak tersedia";
          return;
        }
        let capabilities = {};
        try {
          capabilities = typeof videoTrack.getCapabilities === "function"
            ? videoTrack.getCapabilities()
            : {};
        } catch (error) {
          capabilities = {};
        }
        if (!scannerTorchEnabled) {
          scannerTorchButton.setAttribute("aria-pressed", "false");
        }
        scannerTorchButton.disabled = !capabilities.torch;
        scannerTorchButton.querySelector("span").textContent = !capabilities.torch
          ? "Senter tidak tersedia"
          : scannerTorchEnabled ? "Senter hidup" : "Senter mati";
      }

      function configureScannerZoom() {
        const videoTrack = cameraStream && cameraStream.getVideoTracks()[0];
        if (!videoTrack || typeof videoTrack.getCapabilities !== "function") {
          scannerZoomWrap.hidden = true;
          return;
        }
        let capabilities = {};
        try {
          capabilities = videoTrack.getCapabilities();
        } catch (error) {
          capabilities = {};
        }
        if (!capabilities.zoom) {
          scannerZoomWrap.hidden = true;
          return;
        }
        scannerZoom.min = String(capabilities.zoom.min || 1);
        scannerZoom.max = String(capabilities.zoom.max || 4);
        scannerZoom.step = String(capabilities.zoom.step || 0.1);
        scannerZoom.value = String(capabilities.zoom.min || 1);
        scannerZoomWrap.hidden = false;
      }

      function completeScannerResult(text) {
        const input = activeScanInput;
        if (!input || !text) return;
        input.value = text;
        if (input === entryPhone) validatePhoneNumber();
        scanStatus.textContent = "Kode berhasil dipindai";
        scanStatus.classList.add("success");
        if (navigator.vibrate) navigator.vibrate(80);
        stopScanner();
        input.focus();
        showNotice("Barcode berhasil dipindai. Periksa data sebelum menyimpan.", false);
      }

      let nativeScannerFrame = null;
      let wasmScannerFrame = null;
      let wasmCanvas = null;
      let overlayFrame = null;

      function clearScannerOverlay() {
        if (!scannerOverlay) return;
        const context = scannerOverlay.getContext("2d");
        if (context) context.clearRect(0, 0, scannerOverlay.width, scannerOverlay.height);
      }

      function drawScannerBoundingBox(corners) {
        if (!scannerOverlay || !corners || corners.length < 2) return;
        const scaleX = scannerOverlay.width / Math.max(scannerVideo.videoWidth, 1);
        const scaleY = scannerOverlay.height / Math.max(scannerVideo.videoHeight, 1);
        const context = scannerOverlay.getContext("2d");
        if (!context) return;
        context.clearRect(0, 0, scannerOverlay.width, scannerOverlay.height);
        context.save();
        context.strokeStyle = "#82d5a7";
        context.lineWidth = Math.max(3, scannerOverlay.width * 0.006);
        context.fillStyle = "rgba(130, 213, 167, 0.12)";
        context.beginPath();
        corners.forEach(function (point, index) {
          const x = point.x * scaleX;
          const y = point.y * scaleY;
          if (index === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        });
        context.closePath();
        context.fill();
        context.stroke();
        context.restore();
      }

      function syncScannerOverlaySize() {
        if (!scannerOverlay || !scannerVideo.videoWidth || !scannerVideo.videoHeight) return;
        const bounds = scannerVideo.getBoundingClientRect();
        scannerOverlay.width = bounds.width;
        scannerOverlay.height = bounds.height;
      }
      function getScannerFormats() {
        const nativeFormats = activeScanInput === entryIccd
          ? ["ean_8", "ean_13", "upc_a", "upc_e", "code_128"]
          : ["qr_code", "pdf417", "data_matrix"];

        let zxingFormats = [];
        let hints = null;
        if (window.ZXing) {
          hints = new Map();
          const BarcodeFormat = window.ZXing.BarcodeFormat;
          const DecodeHintType = window.ZXing.DecodeHintType;
          zxingFormats = activeScanInput === entryIccd
            ? [
                BarcodeFormat.EAN_8,
                BarcodeFormat.EAN_13,
                BarcodeFormat.UPC_A,
                BarcodeFormat.UPC_E,
                BarcodeFormat.CODE_128
              ]
            : [
                BarcodeFormat.QR_CODE,
                BarcodeFormat.PDF_417,
                BarcodeFormat.DATA_MATRIX
              ];
          hints.set(DecodeHintType.POSSIBLE_FORMATS, zxingFormats);
          hints.set(DecodeHintType.TRY_HARDER, true);
          hints.set(DecodeHintType.ENABLE_CODE_39_EXTENDED_MODE, true);
        }
        return { nativeFormats: nativeFormats, zxingFormats: zxingFormats, hints: hints };
      }

      async function startNativeBarcodeDetection(requestId) {
        if (!("BarcodeDetector" in window)) return false;
        try {
          const scannerFormats = getScannerFormats();
          let supportedFormats = scannerFormats.nativeFormats;
          if (typeof window.BarcodeDetector.getSupportedFormats === "function") {
            const availableFormats = await window.BarcodeDetector.getSupportedFormats();
            supportedFormats = scannerFormats.nativeFormats.filter(function (format) {
              return availableFormats.includes(format);
            });
          }
          if (!supportedFormats.length) return false;
          const detector = new window.BarcodeDetector({ formats: supportedFormats });
          const detectLoop = async function () {
            if (requestId !== scannerGeneration || scanner.hidden) return;
            try {
              if (scannerVideo.readyState >= 2) {
                const codes = await detector.detect(scannerVideo);
                if (codes.length) {
                  if (codes[0].cornerPoints) drawScannerBoundingBox(codes[0].cornerPoints);
                  completeScannerResult(codes[0].rawValue);
                  return;
                }
              }
            } catch (error) {
              scanStatus.textContent = "Memindai...";
            }
            nativeScannerFrame = window.requestAnimationFrame(detectLoop);
          };
          nativeScannerFrame = window.requestAnimationFrame(detectLoop);
          scanStatus.textContent = "Deteksi cepat aktif";
          return true;
        } catch (error) {
          return false;
        }
      }

      async function startWasmBarcodeDetection(requestId) {
        if (!window.ZXingWASM || typeof window.ZXingWASM.readBarcodes !== "function") return false;
        wasmCanvas = wasmCanvas || document.createElement("canvas");
        const context = wasmCanvas.getContext("2d", { willReadFrequently: true });
        if (!context) return false;

        const scanLoop = async function () {
          if (requestId !== scannerGeneration || scanner.hidden) return;
          if (scannerVideo.readyState < 2) {
            wasmScannerFrame = window.setTimeout(scanLoop, 180);
            return;
          }
          try {
            const width = scannerVideo.videoWidth;
            const height = scannerVideo.videoHeight;
            if (!width || !height) {
              wasmScannerFrame = window.setTimeout(scanLoop, 180);
              return;
            }
            if (wasmCanvas.width !== width) wasmCanvas.width = width;
            if (wasmCanvas.height !== height) wasmCanvas.height = height;
            context.drawImage(scannerVideo, 0, 0, width, height);
            const imageData = context.getImageData(0, 0, width, height);
            const formats = activeScanInput === entryIccd
              ? ["EAN-8", "EAN-13", "UPC-A", "UPC-E", "Code128"]
              : ["QRCode", "PDF417", "DataMatrix"];
            const results = await window.ZXingWASM.readBarcodes(imageData, {
              formats: formats,
              tryHarder: true,
              maxNumberOfSymbols: 1
            });
            if (results.length) {
              if (results[0].position) {
                const position = results[0].position;
                drawScannerBoundingBox([
                  position.topLeft,
                  position.topRight,
                  position.bottomRight,
                  position.bottomLeft
                ]);
              }
              completeScannerResult(results[0].text);
              return;
            }
          } catch (error) {
            scanStatus.textContent = "Deteksi cepat aktif";
          }
          wasmScannerFrame = window.setTimeout(scanLoop, 180);
        };
        wasmScannerFrame = window.setTimeout(scanLoop, 300);
        scanStatus.textContent = "Deteksi cepat aktif";
        return true;
      }

      async function toggleScannerTorch() {
        const videoTrack = cameraStream && cameraStream.getVideoTracks()[0];
        if (!videoTrack || typeof videoTrack.applyConstraints !== "function") {
          showNotice("Senter kamera tidak dapat diatur pada perangkat ini.", true);
          return;
        }
        const enabled = !scannerTorchEnabled;
        scannerTorchButton.disabled = true;
        try {
          await videoTrack.applyConstraints({ advanced: [{ torch: enabled }] });
          scannerTorchEnabled = enabled;
          scannerTorchButton.setAttribute("aria-pressed", String(enabled));
          scannerTorchButton.querySelector("span").textContent = enabled ? "Senter hidup" : "Senter mati";
        } catch (error) {
          showNotice("Senter kamera tidak dapat " + (enabled ? "dinyalakan" : "dimatikan") +
            ": " + error.message, true);
          scannerTorchEnabled = false;
          scannerTorchButton.setAttribute("aria-pressed", "false");
          scannerTorchButton.querySelector("span").textContent = "Senter mati";
        } finally {
          scannerTorchButton.disabled = false;
        }
      }

      async function switchScannerCamera() {
        scannerFacingMode = scannerFacingMode === "environment" ? "user" : "environment";
        const targetInput = activeScanInput;
        const triggerButton = activeScanButton;
        if (!targetInput) return;
        await startScanner(targetInput, triggerButton);
      }

      async function requestScannerAutofocus(videoTrack, requestId) {
        if (scannerFocusRequestPending || requestId !== scannerGeneration) return;
        scannerFocusRequestPending = true;
        try {
          await videoTrack.applyConstraints({ advanced: [{ focusMode: "single-shot" }] });
        } catch (error) {
          if (requestId === scannerGeneration) {
            if (scannerFocusInterval) {
              clearInterval(scannerFocusInterval);
              scannerFocusInterval = null;
            }
            showNotice("Autofokus berkala gagal: " + error.message, true);
          }
        } finally {
          scannerFocusRequestPending = false;
        }
      }

      function startScannerAutofocus(requestId, targetInput) {
        const videoTrack = cameraStream && cameraStream.getVideoTracks()[0];
        if (!videoTrack || typeof videoTrack.applyConstraints !== "function") {
          showNotice("Fokus otomatis berkala tidak dapat diatur pada perangkat ini.", true);
          return;
        }
        const capabilities = typeof videoTrack.getCapabilities === "function"
          ? videoTrack.getCapabilities()
          : {};
        const focusModes = capabilities.focusMode || [];
        if (!focusModes.includes("single-shot")) {
          showNotice(focusModes.includes("continuous")
            ? "Kamera memakai fokus otomatis berkelanjutan; fokus berkala tidak didukung perangkat ini."
            : "Fokus otomatis berkala tidak didukung perangkat ini.", true);
          return;
        }
        const scanHint = targetInput === entryIccd
          ? "Arahkan barcode satu dimensi."
          : "Arahkan QR/Barcode.";
        showNotice(scanHint + " Fokus otomatis dicoba setiap 2 detik.", false);
        requestScannerAutofocus(videoTrack, requestId);
        scannerFocusInterval = setInterval(function () {
          requestScannerAutofocus(videoTrack, requestId);
        }, 2000);
      }

      async function startScanner(targetInput, triggerButton) {
        if (cameraStream) stopScanner();
        const requestId = ++scannerGeneration;
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          showNotice("Kamera tidak tersedia. Buka halaman melalui HTTPS atau localhost, atau masukkan data secara manual.", true);
          return;
        }
        try {
          activeScanInput = targetInput;
          activeScanButton = triggerButton;
          scannerDescription.textContent = targetInput === entryIccd
            ? "ICCD — 1D: EAN-13, EAN-8, UPC-A/E dan Code 128."
            : "Nomor HP — 2D: QR Code, PDF417 atau Data Matrix.";
          scanStatus.textContent = "Memuat kamera...";
          scanStatus.classList.remove("success");
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: { ideal: scannerFacingMode },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
              advanced: [{ focusMode: "continuous" }]
            }
          });
          if (requestId !== scannerGeneration) {
            stream.getTracks().forEach(function (track) { track.stop(); });
            return;
          }
          cameraStream = stream;
          scannerVideo.srcObject = cameraStream;
          configureScannerTorch();
          scanner.hidden = false;
          document.body.classList.add("camera-open");
          await scannerVideo.play();
          syncScannerOverlaySize();
          window.addEventListener("resize", syncScannerOverlaySize);
          stopScanButton.focus();
          configureScannerTorch();
          configureScannerZoom();
          window.setTimeout(configureScannerTorch, 300);
          window.setTimeout(configureScannerZoom, 300);
          window.setTimeout(configureScannerTorch, 1000);
          startScannerAutofocus(requestId, targetInput);
          if (await startWasmBarcodeDetection(requestId)) return;
          if (await startNativeBarcodeDetection(requestId)) return;
          if (!window.ZXingBrowser || !window.ZXingBrowser.BrowserMultiFormatOneDReader ||
              !window.ZXingBrowser.BrowserMultiFormatReader) {
            stopScanner();
            showNotice("Pemindai barcode tidak dapat dimuat. Periksa koneksi internet lalu muat ulang halaman.", true);
            return;
          }
          const Reader = targetInput === entryIccd
            ? window.ZXingBrowser.BrowserMultiFormatOneDReader
            : window.ZXingBrowser.BrowserMultiFormatReader;
          const readerOptions = targetInput === entryIccd
            ? { delayBetweenScanAttempts: 60, delayBetweenScanSuccess: 100 }
            : { delayBetweenScanAttempts: 60, delayBetweenScanSuccess: 100 };
          const scannerFormats = getScannerFormats();
          barcodeReader = scannerFormats.hints
            ? new Reader(scannerFormats.hints, readerOptions)
            : new Reader(undefined, readerOptions);
          const reader = barcodeReader;
          const controls = await reader.decodeFromStream(cameraStream, scannerVideo, function (result, error, controls) {
            if (requestId !== scannerGeneration) return;
            if (result) {
              scannerControls = controls;
              completeScannerResult(result.getText());
              return;
            }
            const errorKind = error && typeof error.getKind === "function"
              ? error.getKind()
              : error && error.name;
            if (error && ["NotFoundException", "ChecksumException", "FormatException"].indexOf(errorKind) < 0) {
              scannerControls = controls;
              stopScanner();
              const errorDetails = error.message ||
                (errorKind && errorKind.length > 3 ? errorKind : "Penyebab tidak diketahui.");
              showNotice("Barcode tidak dapat dipindai: " +
                errorDetails, true);
            }
          });
          if (requestId !== scannerGeneration || scanner.hidden) {
            controls.stop();
            return;
          }
          scannerControls = controls;
        } catch (error) {
          if (requestId !== scannerGeneration) return;
          stopScanner();
          showNotice(error.name === "NotAllowedError" || error.name === "PermissionDeniedError"
            ? "Akses kamera ditolak. Izinkan kamera pada pengaturan situs di browser, lalu coba lagi."
            : "Kamera tidak dapat digunakan: " + error.message, true);
        }
      }

      function readSheet() {
        if (!workbook) return;
        const sheet = workbook.Sheets[sheetSelect.value];
        const values = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false });
        const headerRowIndex = values.findIndex(function (row) {
          return row.some(function (cell) { return String(cell).trim() !== ""; });
        });
        if (headerRowIndex < 0) {
          rows = [];
          rowIndexes = [];
          currentHeaders = [];
          renderTable();
          document.getElementById("row-summary").textContent = "Sheet ini tidak memiliki data";
          return;
        }

        const nonEmpty = values.slice(headerRowIndex).filter(function (row) {
          return row.some(function (cell) { return String(cell).trim() !== ""; });
        });
        const width = nonEmpty.reduce(function (max, row) { return Math.max(max, row.length); }, 0);
        currentHeaders = Array.from({ length: width }, function (_, index) {
          const value = values[headerRowIndex][index];
          return value === undefined || String(value).trim() === "" ? "Kolom " + (index + 1) : String(value);
        });
        const dataRows = values.slice(headerRowIndex + 1).map(function (row, index) {
          return { row: row, rowIndex: headerRowIndex + index + 1 };
        }).filter(function (item) {
          return item.row.some(function (cell) { return String(cell).trim() !== ""; });
        });
        rows = dataRows.map(function (item) {
          return currentHeaders.map(function (_, index) {
            return item.row[index] === undefined || item.row[index] === null ? "" : String(item.row[index]);
          });
        });
        rowIndexes = dataRows.map(function (item) { return item.rowIndex; });
        renderTable();
      }

      function renderTable() {
        const query = appliedSearchQuery.toLocaleLowerCase("id");
        const editable = Boolean(fileHandle && /\.xlsx$/i.test(fileHandle.name) &&
          currentHeaders.length > 0 && getEntryColumns(currentHeaders).every(function (column) { return column >= 0; }));
        const filteredRows = rows.map(function (row, index) {
          return { row: row, index: index };
        }).filter(function (item) {
          return !query || item.row.some(function (cell) { return cell.toLocaleLowerCase("id").includes(query); });
        });
        const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
        currentPage = Math.min(currentPage, pageCount);
        const start = (currentPage - 1) * pageSize;
        const visibleRows = filteredRows.slice(start, start + pageSize);

        tableHead.replaceChildren();
        const headerRow = document.createElement("tr");
        currentHeaders.forEach(function (header) {
          const cell = document.createElement("th");
          cell.scope = "col";
          cell.textContent = header;
          headerRow.appendChild(cell);
        });
        if (editable) {
          const actionHeader = document.createElement("th");
          actionHeader.scope = "col";
          actionHeader.textContent = "Aksi";
          headerRow.appendChild(actionHeader);
        }
        if (currentHeaders.length > 0) tableHead.appendChild(headerRow);

        tableBody.replaceChildren();
        visibleRows.forEach(function (item) {
          const tr = document.createElement("tr");
          item.row.forEach(function (value) {
            const td = document.createElement("td");
            td.textContent = value;
            td.title = value;
            tr.appendChild(td);
          });
          if (editable) {
            const actionCell = document.createElement("td");
            const actions = document.createElement("div");
            actions.className = "row-actions";
            const editButton = document.createElement("button");
            editButton.className = "row-action-button";
            editButton.type = "button";
            editButton.dataset.editRow = String(rowIndexes[item.index]);
            editButton.textContent = "Edit";
            editButton.disabled = Boolean(editingRecord || isWriting);
            actions.appendChild(editButton);
            const deleteButton = document.createElement("button");
            deleteButton.className = "row-delete-button";
            deleteButton.type = "button";
            deleteButton.dataset.deleteRow = String(rowIndexes[item.index]);
            deleteButton.textContent = "Hapus";
            deleteButton.disabled = Boolean(editingRecord || isWriting);
            actions.appendChild(deleteButton);
            actionCell.appendChild(actions);
            tr.appendChild(actionCell);
          }
          tableBody.appendChild(tr);
        });

        const hasRows = rows.length > 0;
        const hasResults = visibleRows.length > 0;
        emptyState.hidden = hasResults;
        tableScroll.hidden = !hasResults;
        pagination.hidden = !hasResults;
        document.getElementById("table-controls").hidden = !workbook;
        document.getElementById("row-summary").textContent = query
          ? filteredRows.length + " dari " + rows.length + " baris cocok"
          : rows.length + " baris data";

        if (!hasRows) {
          emptyState.querySelector("h3").textContent = "Sheet ini belum memiliki data";
          emptyState.querySelector("p").textContent = "Pilih sheet lain atau gunakan file Excel yang berisi tabel.";
        } else if (!hasResults) {
          emptyState.querySelector("h3").textContent = "Data tidak ditemukan";
          emptyState.querySelector("p").textContent = "Coba kata kunci lain atau hapus pencarian Anda.";
        } else {
          emptyState.querySelector("h3").textContent = "Data Anda akan tampil di sini";
          emptyState.querySelector("p").textContent = "Pilih file Excel di atas untuk melihat dan mencari isi spreadsheet Anda.";
        }

        document.getElementById("page-summary").textContent =
          "Menampilkan " + (start + 1) + "–" + Math.min(start + pageSize, filteredRows.length) +
          " dari " + filteredRows.length + " baris";
        document.getElementById("previous-page").disabled = currentPage <= 1;
        document.getElementById("next-page").disabled = currentPage >= pageCount;
      }

      function getEntryColumns(headers) {
        return ["TANGGAL", "NOMOR HP", "ICCD", "TAGING"].map(function (name) {
          return headers.findIndex(function (header) {
            return String(header).trim().toLocaleUpperCase("id") === name;
          });
        });
      }

      function normalizePhoneNumber(value) {
        return String(value).replace(/\D/g, "");
      }

      function findDuplicatePhone(targetWorkbook, phone, record) {
        const normalizedPhone = normalizePhoneNumber(phone);
        if (!normalizedPhone) return null;

        for (const sheetName of targetWorkbook.SheetNames) {
          const sheet = targetWorkbook.Sheets[sheetName];
          const values = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false });
          const headerRowIndex = values.findIndex(function (row) {
            return row.some(function (cell) { return String(cell).trim() !== ""; });
          });
          if (headerRowIndex < 0) continue;

          const phoneColumn = values[headerRowIndex].findIndex(function (header) {
            return String(header).trim().toLocaleUpperCase("id") === "NOMOR HP";
          });
          if (phoneColumn < 0) continue;

          for (let rowIndex = headerRowIndex + 1; rowIndex < values.length; rowIndex += 1) {
            if (record && record.sheetName === sheetName && record.rowIndex === rowIndex) continue;
            if (normalizePhoneNumber(values[rowIndex][phoneColumn]) === normalizedPhone) {
              return { sheetName: sheetName, rowIndex: rowIndex };
            }
          }
        }
        return null;
      }

      function dateCellToInputValue(cell) {
        if (!cell || cell.v === undefined || cell.v === null || cell.v === "") return "";
        let dateParts;
        if (typeof cell.v === "number") {
          dateParts = XLSX.SSF.parse_date_code(cell.v);
          if (!dateParts) return "";
          return dateParts.y + "-" + String(dateParts.m).padStart(2, "0") +
            "-" + String(dateParts.d).padStart(2, "0");
        }
        if (cell.v instanceof Date) {
          dateParts = cell.v;
        } else {
          const text = String(cell.v).trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
          dateParts = new Date(text);
          if (Number.isNaN(dateParts.getTime())) return "";
        }
        return dateParts.getFullYear() + "-" + String(dateParts.getMonth() + 1).padStart(2, "0") +
          "-" + String(dateParts.getDate()).padStart(2, "0");
      }

      function clearEditMode() {
        editingRecord = null;
        sheetSelect.disabled = false;
        cancelEditButton.hidden = true;
        saveEntryButton.textContent = "Tambah ke file asli";
        entryForm.reset();
        entryDate.value = todayAsInputValue();
        entryPhone.setCustomValidity("");
        if (workbook) renderTable();
      }

      function beginEdit(rowIndex) {
        const rowPosition = rowIndexes.indexOf(rowIndex);
        const columns = getEntryColumns(currentHeaders);
        if (rowPosition < 0 || columns.some(function (column) { return column < 0; })) {
          showNotice("Data atau kolom yang akan diedit tidak ditemukan.", true);
          return;
        }
        const sheetName = sheetSelect.value;
        const sheet = workbook.Sheets[sheetName];
        const row = rows[rowPosition];
        const dateCell = sheet[XLSX.utils.encode_cell({ r: rowIndex, c: columns[0] })];
        const dateValue = dateCellToInputValue(dateCell);

        editingRecord = {
          sheetName: sheetName,
          rowIndex: rowIndex,
          originalValues: columns.map(function (column) { return (row[column] || "").trim(); })
        };
        entryDate.value = dateValue;
        entryPhone.value = row[columns[1]] || "";
        entryIccd.value = row[columns[2]] || "";
        entryTagging.value = (row[columns[3]] || "").toLocaleUpperCase("id");
        validatePhoneNumber();
        sheetSelect.disabled = true;
        cancelEditButton.hidden = false;
        saveEntryButton.textContent = "Simpan perubahan";
        renderTable();
        entryForm.scrollIntoView({ behavior: "smooth", block: "center" });
        showNotice("Mode edit: ubah data lalu simpan perubahan.", false);
      }

      function openFile(file, handle) {
        if (!file) return;
        if (editingRecord) clearEditMode();
        fileHandle = null;
        fileActions.hidden = false;
        chooseButton.hidden = false;
        replaceButton.hidden = true;
        saveEntryButton.disabled = true;
        if (!/\.(xlsx|xls|xlsm|xlsb|csv)$/i.test(file.name)) {
          showNotice("Format file tidak didukung. Pilih file .xlsx, .xls, atau .csv.", true);
          return;
        }
        if (typeof XLSX === "undefined") {
          showNotice("Pustaka pembaca Excel tidak dapat dimuat. Periksa koneksi internet lalu muat ulang halaman.", true);
          return;
        }

        const reader = new FileReader();
        reader.onload = function (event) {
          try {
            workbook = XLSX.read(event.target.result, { type: "array" });
            if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
              throw new Error("File tidak berisi sheet yang dapat dibaca.");
            }

            document.getElementById("file-name").textContent = file.name;
            document.getElementById("file-detail").textContent =
              (file.size / 1024).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " KB · " +
              (handle ? "Data dapat disimpan langsung ke file asli" : typeof window.showOpenFilePicker === "function"
                ? "Pratinjau saja; pilih .xlsx lewat tombol untuk mengedit file asli"
                : "Pratinjau saja; browser ini tidak mendukung edit file langsung");
            document.getElementById("sheet-title").textContent = "Isi spreadsheet";
            fileHandle = handle || null;
            saveEntryButton.disabled = !fileHandle || !/\.xlsx$/i.test(file.name);
            fileActions.hidden = true;
            chooseButton.hidden = true;
            replaceButton.hidden = false;
            sheetSelect.replaceChildren();
            workbook.SheetNames.forEach(function (name) {
              const option = document.createElement("option");
              option.value = name;
              option.textContent = name;
              sheetSelect.appendChild(option);
            });
            searchInput.value = "";
            appliedSearchQuery = "";
            currentPage = 1;
            readSheet();
            showNotice(fileHandle
              ? "File siap. Data baru dapat disimpan langsung ke file asli."
              : typeof window.showOpenFilePicker === "function"
                ? "File dibuka untuk pratinjau. Pilih file .xlsx lewat tombol untuk memberi izin edit."
                : "Browser ini tidak mendukung edit file langsung. Gunakan Chrome atau Edge untuk menyimpan ke file asli.", false);
          } catch (error) {
            workbook = null;
            fileHandle = null;
            rows = [];
            rowIndexes = [];
            currentHeaders = [];
            saveEntryButton.disabled = true;
            fileActions.hidden = false;
            chooseButton.hidden = false;
            replaceButton.hidden = true;
            renderTable();
            showNotice(error.message || "File tidak dapat dibaca. Pastikan file Excel tidak rusak.", true);
          }
        };
        reader.onerror = function () {
          fileHandle = null;
          saveEntryButton.disabled = true;
          fileActions.hidden = false;
          chooseButton.hidden = false;
          replaceButton.hidden = true;
          showNotice("File gagal dibaca oleh browser. Coba pilih file lain.", true);
        };
        reader.readAsArrayBuffer(file);
      }

      async function selectFile() {
        if (typeof window.showOpenFilePicker === "function") {
          try {
            const handles = await window.showOpenFilePicker({
              multiple: false,
              types: [{
                description: "Excel Workbook",
                accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] }
              }]
            });
            const handle = handles[0];
            openFile(await handle.getFile(), handle);
          } catch (error) {
            if (error.name !== "AbortError") {
              showNotice("File tidak dapat dipilih: " + error.message, true);
            }
          }
          return;
        }
        fileInput.click();
      }

      async function createTemplate() {
        if (typeof XLSX === "undefined") {
          showNotice("Pustaka Excel tidak dapat dimuat. Periksa koneksi internet lalu muat ulang halaman.", true);
          return;
        }

        createTemplateButton.disabled = true;
        try {
          const templateWorkbook = XLSX.utils.book_new();
          const templateSheet = XLSX.utils.aoa_to_sheet([["Tanggal", "Nomor HP", "ICCD", "TAGING"]]);
          templateSheet["!cols"] = [{ wch: 14 }, { wch: 18 }, { wch: 18 }, { wch: 14 }];
          templateSheet["!autofilter"] = { ref: "A1:D1" };
          XLSX.utils.book_append_sheet(templateWorkbook, templateSheet, "Data");

          if (typeof window.showSaveFilePicker === "function") {
            const handle = await window.showSaveFilePicker({
              suggestedName: "Template.xlsx",
              types: [{
                description: "Excel Workbook",
                accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] }
              }]
            });
            await saveOriginalWorkbook(handle, templateWorkbook);
            openFile(await handle.getFile(), handle);
            return;
          }

          const output = XLSX.write(templateWorkbook, { bookType: "xlsx", type: "array" });
          const blob = new Blob([output], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          });
          const url = URL.createObjectURL(blob);
          const downloadLink = document.createElement("a");
          downloadLink.href = url;
          downloadLink.download = "Template Ruang Data.xlsx";
          document.body.appendChild(downloadLink);
          downloadLink.click();
          downloadLink.remove();
          window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
          showNotice("Template berhasil diunduh. Pilih file tersebut untuk mulai mengisi data.", false);
        } catch (error) {
          if (error.name !== "AbortError") {
            showNotice("Template gagal dibuat: " + error.message, true);
          }
        } finally {
          createTemplateButton.disabled = false;
        }
      }

      async function loadOriginalSheetForWrite(record) {
        const targetHandle = fileHandle;
        if (!targetHandle || !/\.xlsx$/i.test(targetHandle.name)) {
          throw new Error("Pilih file .xlsx menggunakan tombol di atas agar browser dapat mengedit file aslinya.");
        }
        const permission = await targetHandle.queryPermission({ mode: "readwrite" });
        if (permission !== "granted" &&
            await targetHandle.requestPermission({ mode: "readwrite" }) !== "granted") {
          throw new Error("Izin tulis file tidak diberikan.");
        }

        const latestFile = await targetHandle.getFile();
        const latestWorkbook = XLSX.read(await latestFile.arrayBuffer(), { type: "array" });
        const sheetName = record ? record.sheetName : sheetSelect.value;
        const sheet = latestWorkbook.Sheets[sheetName];
        if (!sheet) throw new Error("Sheet yang dipilih tidak ditemukan di file.");

        const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false });
        const headerRowIndex = matrix.findIndex(function (row) {
          return row.some(function (cell) { return String(cell).trim() !== ""; });
        });
        if (headerRowIndex < 0) throw new Error("Sheet tidak memiliki baris header.");

        const headers = matrix[headerRowIndex];
        const columns = getEntryColumns(headers);
        if (columns.some(function (column) { return column < 0; })) {
          throw new Error("Header sheet harus memuat Tanggal, Nomor HP, ICCD, dan TAGING.");
        }

        return {
          targetHandle: targetHandle,
          latestWorkbook: latestWorkbook,
          sheet: sheet,
          matrix: matrix,
          headerRowIndex: headerRowIndex,
          columns: columns
        };
      }

      function verifyOriginalRecord(record, matrix, headerRowIndex, columns) {
        if (record.rowIndex <= headerRowIndex || record.rowIndex >= matrix.length) {
          throw new Error("Baris yang dipilih tidak ditemukan. Muat ulang file lalu coba lagi.");
        }
        const currentRow = matrix[record.rowIndex] || [];
        const currentValues = columns.map(function (column) {
          return currentRow[column] === undefined || currentRow[column] === null
            ? ""
            : String(currentRow[column]).trim();
        });
        if (currentValues.some(function (value, index) {
          return value !== record.originalValues[index];
        })) {
          throw new Error("Data file berubah sejak dipilih. Muat ulang file sebelum mengubahnya.");
        }
      }

      async function saveOriginalWorkbook(targetHandle, targetWorkbook) {
        const output = XLSX.write(targetWorkbook, { bookType: "xlsx", type: "array" });
        const writable = await targetHandle.createWritable();
        try {
          await writable.write(output);
          await writable.close();
        } catch (error) {
          await writable.abort();
          throw error;
        }
        if (fileHandle === targetHandle) workbook = targetWorkbook;
      }

      function updateVisibleRow(targetHandle, sheetName, rowIndex, values, columns, isNewRow) {
        if (fileHandle !== targetHandle || sheetSelect.value !== sheetName) return;
        const tableScrollTop = tableScroll.scrollTop;
        if (isNewRow) {
          const row = Array(currentHeaders.length).fill("");
          values.forEach(function (value, index) {
            row[columns[index]] = value;
          });
          rows.push(row);
          rowIndexes.push(rowIndex);
        } else {
          const rowPosition = rowIndexes.indexOf(rowIndex);
          if (rowPosition < 0) return;
          const row = rows[rowPosition].slice();
          values.forEach(function (value, index) {
            row[columns[index]] = value;
          });
          rows[rowPosition] = row;
        }
        renderTable();
        tableScroll.scrollTop = tableScrollTop;
      }

      function removeVisibleRow(targetHandle, sheetName, rowIndex) {
        if (fileHandle !== targetHandle || sheetSelect.value !== sheetName) return;
        const rowPosition = rowIndexes.indexOf(rowIndex);
        if (rowPosition < 0) return;
        const tableScrollTop = tableScroll.scrollTop;
        rows.splice(rowPosition, 1);
        rowIndexes.splice(rowPosition, 1);
        renderTable();
        tableScroll.scrollTop = tableScrollTop;
      }

      async function writeEntryToOriginal(entry, record) {
        const context = await loadOriginalSheetForWrite(record);
        const targetHandle = context.targetHandle;
        const sheet = context.sheet;
        const sheetName = record ? record.sheetName : sheetSelect.value;
        const matrix = context.matrix;
        const columns = context.columns;
        const duplicate = findDuplicatePhone(context.latestWorkbook, entry.phone, record);
        if (duplicate) {
          throw new Error("Nomor HP sudah terdaftar pada sheet " + duplicate.sheetName +
            ", baris " + (duplicate.rowIndex + 1) + ".");
        }
        const values = [entry.date, entry.phone, entry.iccd, entry.tagging];
        let writtenRowIndex;
        if (record) {
          verifyOriginalRecord(record, matrix, context.headerRowIndex, columns);
          writtenRowIndex = record.rowIndex;
          values.forEach(function (value, index) {
            const address = XLSX.utils.encode_cell({ r: record.rowIndex, c: columns[index] });
            const cell = sheet[address] || {};
            cell.t = "s";
            cell.v = value;
            delete cell.w;
            sheet[address] = cell;
          });
        } else {
          const lastDataRow = matrix.reduce(function (lastIndex, row, index) {
            return row.some(function (cell) { return String(cell).trim() !== ""; }) ? index : lastIndex;
          }, context.headerRowIndex);
          writtenRowIndex = lastDataRow + 1;
          const newRow = Array(Math.max(matrix[context.headerRowIndex].length, currentHeaders.length)).fill("");
          values.forEach(function (value, index) {
            newRow[columns[index]] = value;
          });
          XLSX.utils.sheet_add_aoa(sheet, [newRow], { origin: { r: writtenRowIndex, c: 0 } });
        }

        await saveOriginalWorkbook(targetHandle, context.latestWorkbook);
        updateVisibleRow(targetHandle, sheetName, writtenRowIndex, values, columns, !record);
      }

      async function deleteEntryFromOriginal(record) {
        const context = await loadOriginalSheetForWrite(record);
        verifyOriginalRecord(record, context.matrix, context.headerRowIndex, context.columns);
        const range = XLSX.utils.decode_range(context.sheet["!ref"]);
        for (let column = 0; column <= range.e.c; column += 1) {
          delete context.sheet[XLSX.utils.encode_cell({ r: record.rowIndex, c: column })];
        }
        await saveOriginalWorkbook(context.targetHandle, context.latestWorkbook);
        removeVisibleRow(context.targetHandle, record.sheetName, record.rowIndex);
      }

      function openDeleteDialog(record, trigger) {
        pendingDeleteRecord = record;
        deleteTrigger = trigger;
        deleteDetail.textContent = "Nomor HP " + record.originalValues[1] +
          " akan dihapus dari file Excel.";
        deleteConfirmDialog.hidden = false;
        document.body.classList.add("delete-dialog-open");
        cancelDeleteButton.focus();
      }

      function closeDeleteDialog() {
        deleteConfirmDialog.hidden = true;
        document.body.classList.remove("delete-dialog-open");
        pendingDeleteRecord = null;
        if (deleteTrigger && deleteTrigger.isConnected) deleteTrigger.focus();
        deleteTrigger = null;
      }

      async function confirmDelete() {
        const record = pendingDeleteRecord;
        if (!record) return;
        closeDeleteDialog();
        isWriting = true;
        saveEntryButton.disabled = true;
        chooseButton.disabled = true;
        replaceButton.disabled = true;
        renderTable();
        showNotice("Menghapus data dari file asli...", false, true);
        try {
          await deleteEntryFromOriginal(record);
          showNotice("Data berhasil dihapus dari file asli.", false);
        } catch (error) {
          showNotice("Data gagal dihapus dari file asli: " + error.message, true);
        } finally {
          isWriting = false;
          chooseButton.disabled = false;
          replaceButton.disabled = false;
          saveEntryButton.disabled = !fileHandle;
          renderTable();
        }
      }

      chooseButton.addEventListener("click", selectFile);
      replaceButton.addEventListener("click", selectFile);
      createTemplateButton.addEventListener("click", createTemplate);
      tableBody.addEventListener("click", function (event) {
        const editButton = event.target.closest("[data-edit-row]");
        if (editButton) {
          beginEdit(Number(editButton.dataset.editRow));
          return;
        }
        const deleteButton = event.target.closest("[data-delete-row]");
        if (deleteButton) {
          const rowIndex = Number(deleteButton.dataset.deleteRow);
          const rowPosition = rowIndexes.indexOf(rowIndex);
          const columns = getEntryColumns(currentHeaders);
          if (rowPosition < 0 || columns.some(function (column) { return column < 0; })) {
            showNotice("Data yang akan dihapus tidak ditemukan.", true);
            return;
          }
          openDeleteDialog({
            sheetName: sheetSelect.value,
            rowIndex: rowIndex,
            originalValues: columns.map(function (column) {
              return (rows[rowPosition][column] || "").trim();
            })
          }, deleteButton);
        }
      });
      cancelDeleteButton.addEventListener("click", closeDeleteDialog);
      confirmDeleteButton.addEventListener("click", confirmDelete);
      deleteConfirmDialog.addEventListener("click", function (event) {
        if (event.target === deleteConfirmDialog) closeDeleteDialog();
      });
      cancelEditButton.addEventListener("click", function () {
        clearEditMode();
        showNotice("Edit dibatalkan. File asli tidak berubah.", false);
      });
      fileInput.addEventListener("change", function (event) {
        openFile(event.target.files[0], null);
        fileInput.value = "";
      });
      entryPhone.addEventListener("input", validatePhoneNumber);
      entryForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!entryForm.reportValidity()) return;
        const formData = new FormData(entryForm);
        const entry = {
          date: String(formData.get("date")).trim(),
          phone: String(formData.get("phone")).trim(),
          iccd: String(formData.get("iccd")).trim(),
          tagging: String(formData.get("tagging")).trim()
        };
        const recordToEdit = editingRecord;
        isWriting = true;
        saveEntryButton.disabled = true;
        chooseButton.disabled = true;
        replaceButton.disabled = true;
        showNotice(recordToEdit ? "Menyimpan perubahan..." : "Menyimpan data ke file asli...", false, true);
        try {
          await writeEntryToOriginal(entry, recordToEdit);
          clearEditMode();
          showNotice(recordToEdit
            ? "Perubahan berhasil disimpan ke file asli."
            : "Data berhasil ditambahkan dan disimpan ke file asli.", false);
        } catch (error) {
          showNotice((recordToEdit ? "Perubahan gagal disimpan" : "Data gagal ditambahkan") +
            " ke file asli: " + error.message, true);
        } finally {
          isWriting = false;
          chooseButton.disabled = false;
          replaceButton.disabled = false;
          saveEntryButton.disabled = !fileHandle;
          renderTable();
        }
      });
      scanButton.addEventListener("click", function () { startScanner(entryPhone, scanButton); });
      iccdScanButton.addEventListener("click", function () { startScanner(entryIccd, iccdScanButton); });
      scannerTorchButton.addEventListener("click", toggleScannerTorch);
      scannerSwitchButton.addEventListener("click", switchScannerCamera);
      scannerZoom.addEventListener("input", async function () {
        const videoTrack = cameraStream && cameraStream.getVideoTracks()[0];
        if (!videoTrack || typeof videoTrack.applyConstraints !== "function") return;
        try {
          await videoTrack.applyConstraints({ advanced: [{ zoom: Number(scannerZoom.value) }] });
        } catch (error) {
          showNotice("Zoom kamera tidak dapat diatur pada perangkat ini.", true);
        }
      });
      scanner.addEventListener("click", function (event) {
        if (event.target === scanner) {
          stopScanner();
          showNotice("Pemindaian dihentikan. Data tetap dapat diinput manual.", false);
        }
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && !deleteConfirmDialog.hidden) {
          closeDeleteDialog();
          return;
        }
        if (event.key === "Escape" && !scanner.hidden) {
          stopScanner();
          showNotice("Pemindaian dihentikan. Data tetap dapat diinput manual.", false);
        }
      });
      stopScanButton.addEventListener("click", function () {
        stopScanner();
        showNotice("Pemindaian dihentikan. Data tetap dapat diinput manual.", false);
      });
      sheetSelect.addEventListener("change", function () {
        currentPage = 1;
        readSheet();
      });
      function applySearch() {
        appliedSearchQuery = searchInput.value.trim();
        currentPage = 1;
        renderTable();
      }
      searchButton.addEventListener("click", applySearch);
      searchInput.addEventListener("keydown", function (event) {
        if (event.key === "Enter") {
          event.preventDefault();
          applySearch();
        }
      });
      document.getElementById("previous-page").addEventListener("click", function () {
        currentPage -= 1;
        renderTable();
      });
      document.getElementById("next-page").addEventListener("click", function () {
        currentPage += 1;
        renderTable();
      });

      ["dragenter", "dragover"].forEach(function (eventName) {
        dropZone.addEventListener(eventName, function (event) {
          event.preventDefault();
          dropZone.style.borderColor = "#80b398";
          dropZone.style.background = "#f8fbf8";
        });
      });
      ["dragleave", "drop"].forEach(function (eventName) {
        dropZone.addEventListener(eventName, function (event) {
          event.preventDefault();
          dropZone.style.borderColor = "";
          dropZone.style.background = "";
        });
      });
      dropZone.addEventListener("drop", function (event) {
        openFile(event.dataTransfer.files[0], null);
      });
    }());
  