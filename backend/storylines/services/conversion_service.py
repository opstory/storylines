import os
import subprocess
import tempfile
import shutil
from typing import Optional
from storylines.utils.logging_config import get_logger

logger = get_logger(__name__)

CONVERTIBLE_FORMATS = {".docx", ".pptx", ".doc", ".ppt", ".xlsx", ".ods"}


def libreoffice_available() -> bool:
    """Check if LibreOffice is available in the system."""
    return shutil.which("libreoffice") is not None


def convert_document_to_pdf(file_data: bytes, original_filename: str) -> Optional[bytes]:
    """Convert DOCX/PPTX/XLSX/ODS documents to PDF using LibreOffice headless mode."""
    try:
        # Check if LibreOffice is available
        if not libreoffice_available():
            logger.warning("LibreOffice is not installed. Document conversion is not available.")
            return None

        file_ext = os.path.splitext(original_filename)[1].lower()
        if file_ext not in CONVERTIBLE_FORMATS:
            logger.warning(f"Document format {file_ext} not convertible")
            return None

        # Create temporary files for input and output
        with tempfile.TemporaryDirectory() as temp_dir:
            input_path = os.path.join(temp_dir, original_filename)
            output_dir = temp_dir

            # Write input file
            with open(input_path, "wb") as f:
                f.write(file_data)

            # Convert using LibreOffice headless
            try:
                result = subprocess.run(
                    [
                        "libreoffice",
                        "--headless",
                        "--convert-to",
                        "pdf",
                        "--outdir",
                        output_dir,
                        input_path,
                    ],
                    capture_output=True,
                    timeout=30,
                    text=True,
                )

                if result.returncode != 0:
                    logger.error(f"LibreOffice conversion failed: {result.stderr}")
                    return None

                # Get the converted PDF filename
                pdf_filename = os.path.splitext(original_filename)[0] + ".pdf"
                pdf_path = os.path.join(output_dir, pdf_filename)

                if not os.path.exists(pdf_path):
                    logger.error(f"Converted PDF not found at {pdf_path}")
                    return None

                # Read and return the PDF bytes
                with open(pdf_path, "rb") as f:
                    return f.read()

            except subprocess.TimeoutExpired:
                logger.error(f"LibreOffice conversion timeout for {original_filename}")
                return None
            except Exception as e:
                logger.error(f"Error during conversion: {e}")
                return None

    except Exception as e:
        logger.error(f"Error in convert_document_to_pdf: {e}")
        return None


def is_convertible_format(content_type: str) -> bool:
    """Check if a content type is convertible to PDF."""
    convertible_types = {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",  # docx
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",  # pptx
        "application/msword",  # doc
        "application/vnd.ms-powerpoint",  # ppt
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",  # xlsx
        "application/vnd.oasis.opendocument.spreadsheet",  # ods
    }
    return content_type in convertible_types
