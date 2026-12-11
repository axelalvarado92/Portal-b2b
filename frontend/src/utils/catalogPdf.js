const DEFAULT_PRODUCT_IMAGE = "/product-placeholder.png";

async function loadProductImage(url) {
  const response = await fetch(url, {
    mode: "cors",
    credentials: "omit",
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`No se pudo cargar la imagen: ${url}`);
  }

  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);

  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;

  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0);

  bitmap.close();

  return canvas.toDataURL("image/jpeg", 0.9);
}

function formatAttributes(attributes) {
  if (!attributes || typeof attributes !== "object") {
    return "";
  }

  return Object.entries(attributes)
    .map(([key, value]) => `${key}: ${value}`)
    .join(" | ");
}

export async function generateCatalogPdf(companyName, products) {
  const { default: jsPDF } = await import("jspdf");

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  const margin = 15;
  const contentWidth = pageWidth - margin * 2;

  let y = 20;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text("Catálogo de productos", margin, y);

  y += 9;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  pdf.text(companyName || "Empresa", margin, y);

  y += 12;

  pdf.setDrawColor(210);
  pdf.line(margin, y, pageWidth - margin, y);

  y += 8;

  for (const product of products) {
    const variants = product.variants || [];

    const variantLines = variants.length
      ? variants.map((variant) => {
          const sku = variant.sku || "Sin SKU";
          const attributes = formatAttributes(variant.attributes);

          return attributes
            ? `${sku} - ${attributes}`
            : sku;
        })
      : ["Sin variantes"];

    const imageHeight = 32;
    const imageWidth = 32;
    const textX = margin + imageWidth + 8;
    const textWidth = contentWidth - imageWidth - 8;

    const variantText = variantLines.join("\n");

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);

    const wrappedVariants = pdf.splitTextToSize(
      variantText,
      textWidth
    );

    const requiredHeight = Math.max(
      imageHeight,
      18 + wrappedVariants.length * 5
    ) + 12;

    if (y + requiredHeight > pageHeight - margin) {
      pdf.addPage();
      y = 20;
    }

    let imageData = null;

    try {
      imageData = await loadProductImage(
        product.image_url || DEFAULT_PRODUCT_IMAGE
      );
    } catch (error) {
      console.warn(
        `No se pudo cargar la imagen de "${product.name}". Se utilizará el marcador predeterminado.`,
        error
      );
    }
    
    if (imageData) {
      pdf.addImage(imageData, "JPEG", margin, y, imageWidth, imageHeight);
    } else {
      pdf.setDrawColor(190);
      pdf.rect(margin, y, imageWidth, imageHeight);
      pdf.setFontSize(7);
      pdf.text("Sin imagen", margin + 5, y + 17);
    }

    pdf.setTextColor(30);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);

    const nameLines = pdf.splitTextToSize(
      product.name || "Producto sin nombre",
      textWidth
    );

    pdf.text(nameLines, textX, y + 4);

    let textY = y + 4 + nameLines.length * 5;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);

    pdf.text(
      `Código: ${product.code || "-"}`,
      textX,
      textY
    );

    textY += 6;

    pdf.setFont("helvetica", "bold");
    pdf.text("Variantes:", textX, textY);

    textY += 5;

    pdf.setFont("helvetica", "normal");
    pdf.text(wrappedVariants, textX, textY);

    y += requiredHeight;

    pdf.setDrawColor(220);
    pdf.line(margin, y - 4, pageWidth - margin, y - 4);
  }

  const fileName = (companyName || "empresa")
    .trim()
    .replace(/[^a-z0-9-_]/gi, "_");

  pdf.save(`catalogo_${fileName}.pdf`);
}