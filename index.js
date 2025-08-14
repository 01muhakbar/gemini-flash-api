const express = require("express");
const dotenv = require("dotenv");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const mime = require("mime-types");
const { GoogleGenerativeAI } = require("@google/generative-ai");

dotenv.config();
const app = express();
app.use(express.json());

// Inisialisasi Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "models/gemini-1.5-flash" });

// Konfigurasi Multer dengan diskStorage untuk menyimpan ekstensi file
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads/");
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    // Bagian ini sudah benar untuk menambahkan ekstensi
    cb(
      null,
      file.fieldname + "-" + uniqueSuffix + path.extname(file.originalname)
    );
  },
});

const upload = multer({ storage: storage });

// Fungsi bantuan untuk konversi gambar
function imageToGenerativePart(filePath) {
  const mimeType = mime.lookup(filePath);
  if (!mimeType) {
    throw new Error("Could not determine MIME type of the file.");
  }
  return {
    inlineData: {
      data: fs.readFileSync(filePath).toString("base64"),
      mimeType,
    },
  };
}

// Endpoint untuk teks saja
app.post("/generate-text", async (req, res) => {
  const { prompt } = req.body;
  if (!prompt) {
    return res.status(400).json({ error: "Prompt is required" });
  }
  try {
    const result = await model.generateContent(prompt);
    const response = await result.response;
    res.json({ output: response.text() });
  } catch (error) {
    console.error("Error in /generate-text:", error);
    res.status(500).json({ error: error.message });
  }
});

// Endpoint untuk gambar dan teks
app.post("/generate-from-image", upload.single("image"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "Image file is required" });
  }
  try {
    const prompt =
      req.body.prompt || "Jelaskan apa yang ada di dalam gambar ini.";
    const imagePart = imageToGenerativePart(req.file.path);
    const result = await model.generateContent([prompt, imagePart]);
    const response = await result.response;
    res.json({ output: response.text() });
  } catch (error) {
    console.error("Error in /generate-from-image:", error);
    res.status(500).json({ error: error.message });
  } finally {
    fs.unlinkSync(req.file.path);
  }
});

// Endpoint untuk document
app.post(
  "/generate-from-document",
  upload.single("document"),
  async (req, res) => {
    // 1. Validasi apakah file berhasil di-upload
    if (!req.file) {
      return res.status(400).json({ error: "Document file is required." });
    }

    const filePath = req.file.path;

    try {
      // 2. Membaca file dan mengubahnya ke format yang dibutuhkan Gemini
      const buffer = fs.readFileSync(filePath);
      const base64Data = buffer.toString("base64");
      const mimeType = req.file.mimetype;

      const documentPart = {
        inlineData: {
          data: base64Data,
          mimeType,
        },
      };

      // 3. Menyiapkan prompt dan mengirim request ke model
      const prompt =
        req.body.prompt || "Analyze this document and provide a summary.";
      const result = await model.generateContent([prompt, documentPart]);
      const response = await result.response;

      // 4. Mengirim hasil sebagai respons
      res.json({ output: response.text() });
    } catch (error) {
      // 5. Menangani error jika terjadi
      console.error("Error in /generate-from-document:", error);
      res.status(500).json({ error: error.message });
    } finally {
      // 6. Selalu hapus file sementara setelah selesai, baik berhasil maupun gagal
      fs.unlinkSync(filePath);
    }
  }
);

// Endpoint untuk audio
app.post("/generate-from-audio", upload.single("audio"), async (req, res) => {
  // 1. Validasi untuk memastikan file audio di-upload
  if (!req.file) {
    return res.status(400).json({ error: "Audio file is required." });
  }

  const filePath = req.file.path;

  try {
    // 2. Membaca file audio dan mengubahnya ke format base64
    const audioBuffer = fs.readFileSync(filePath);
    const base64Audio = audioBuffer.toString("base64");
    const audioPart = {
      inlineData: {
        data: base64Audio,
        mimeType: req.file.mimetype,
      },
    };

    // 3. Menyiapkan prompt (bisa dari body atau default)
    const prompt = req.body.prompt || "Transcribe this audio.";

    // 4. Mengirim request ke model AI
    const result = await model.generateContent([prompt, audioPart]);
    const response = await result.response;

    // 5. Mengirim hasil transkripsi/analisis
    res.json({ output: response.text() });
  } catch (error) {
    // 6. Menangani jika ada error
    console.error("Error in /generate-from-audio:", error);
    res.status(500).json({ error: error.message });
  } finally {
    // 7. Selalu hapus file audio sementara setelah selesai
    fs.unlinkSync(filePath);
  }
});

// Jalankan server
const port = 3000;
app.listen(port, () => {
  console.log(`🚀 Server siap di http://localhost:${port}`);
});
