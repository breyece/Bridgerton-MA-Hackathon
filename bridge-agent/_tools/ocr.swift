// Local OCR using macOS Vision. Originals are never modified.
import AppKit
import CoreText
import PDFKit
import Vision

func run() throws {
    guard CommandLine.arguments.count == 3,
          let document = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])) else {
        throw NSError(domain: "BridgeOCR", code: 1, userInfo: [NSLocalizedDescriptionKey: "Cannot open source PDF"])
    }
    let output = URL(fileURLWithPath: CommandLine.arguments[2])
    guard let context = CGContext(output as CFURL, mediaBox: nil, nil) else {
        throw NSError(domain: "BridgeOCR", code: 2)
    }
    defer { context.closePDF() }
    for index in 0..<document.pageCount {
        try autoreleasepool {
            guard let page = document.page(at: index) else { return }
            let bounds = page.bounds(for: .mediaBox)
            context.beginPDFPage([kCGPDFContextMediaBox as String: NSData(bytes: [bounds], length: MemoryLayout<CGRect>.size)] as CFDictionary)
            page.draw(with: .mediaBox, to: context)
            defer { context.endPDFPage() }
            // Preserve pages that already have usable digital text.
            if (page.string ?? "").filter({ !$0.isWhitespace }).count >= 80 { return }
            let image = page.thumbnail(of: NSSize(width: bounds.width * 4, height: bounds.height * 4), for: .mediaBox)
            guard let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
                throw NSError(domain: "BridgeOCR", code: 3)
            }
            let request = VNRecognizeTextRequest()
            request.usesCPUOnly = true
            request.recognitionLevel = .accurate
            request.recognitionLanguages = ["en-US"]
            request.usesLanguageCorrection = false
            request.minimumTextHeight = 0.004
            try VNImageRequestHandler(cgImage: cgImage, options: [:]).perform([request])
            for observation in request.results ?? [] {
                guard let candidate = observation.topCandidates(1).first else { continue }
                let box = observation.boundingBox
                let font = CTFontCreateWithName("Helvetica" as CFString, max(1, box.height * bounds.height), nil)
                let string = NSAttributedString(string: candidate.string, attributes: [
                    kCTFontAttributeName as NSAttributedString.Key: font,
                    kCTLigatureAttributeName as NSAttributedString.Key: 0
                ])
                let line = CTLineCreateWithAttributedString(string)
                let width = CTLineGetTypographicBounds(line, nil, nil, nil)
                guard width > 0 else { continue }
                context.saveGState()
                context.translateBy(x: box.minX * bounds.width, y: box.minY * bounds.height)
                context.scaleBy(x: box.width * bounds.width / width, y: 1)
                context.setTextDrawingMode(.invisible)
                context.textMatrix = .identity
                context.textPosition = .zero
                CTLineDraw(line, context)
                context.restoreGState()
            }
        }
    }
}

do {
    try run()
} catch {
    FileHandle.standardError.write(Data("Local PDF OCR failed: \(error)\n".utf8))
    exit(1)
}
