import logging
import sys
import hashlib
from storylines.utils.config import get_config


class ColoredFormatter(logging.Formatter):
    """Custom formatter with colors for different log components"""

    _file_colors = {}

    # ANSI color codes
    COLORS = {
        "TIMESTAMP": "\033[90m",  # Dark gray
        "DEBUG": "\033[94m",  # Blue
        "INFO": "\033[92m",  # Green
        "WARNING": "\033[93m",  # Yellow
        "ERROR": "\033[91m",  # Red
        "CRITICAL": "\033[95m",  # Magenta
        "RESET": "\033[0m",  # Reset color
        "BOLD": "\033[1m",  # Bold
    }

    def _hash_based_color(self, name):
        """Generate a consistent color based on the hash of the name"""
        # Create a hash of the name
        hash_obj = hashlib.md5(name.encode())
        hash_int = int(hash_obj.hexdigest()[10:16], 16)

        # Map to a bright color range (82-201 for good visibility)
        color_code = 82 + (hash_int % 120)
        return f"\033[38;5;{color_code}m"

    def _get_file_color(self, name):
        """Get or assign a consistent color for a file/module name"""
        if name not in self._file_colors:
            # Assign a hash-based color for consistent results across runs
            self._file_colors[name] = self._hash_based_color(name)
        return self._file_colors[name]

    def format(self, record):
        # Extract components
        timestamp = self.formatTime(record, self.datefmt)
        name = record.name
        levelname = record.levelname
        message = record.getMessage()

        # Get consistent color for this file/module
        file_color = self._get_file_color(name)

        # Apply colors
        colored_timestamp = f"{self.COLORS['TIMESTAMP']}{timestamp}{self.COLORS['RESET']}"
        colored_name = f"{self.COLORS['BOLD']}{file_color}{name}{self.COLORS['RESET']}"
        colored_level = f"{self.COLORS.get(levelname, '')}{levelname}" f"{self.COLORS['RESET']}"

        # Reconstruct with colors
        return f"[{colored_timestamp} {colored_name} {colored_level}] {message}"


def setup_logging():
    config = get_config()

    # Get log level from config, default to INFO if not found
    level_str = config.get("logging", "LEVEL", default="INFO")
    try:
        log_level = getattr(logging, level_str.upper())
        logger = logging.getLogger(__name__)
        logger.debug(f"Log level set to: {level_str.upper()}")
    except (KeyError, AttributeError):
        logger = logging.getLogger(__name__)
        if level_str is not None:
            logger.warning(f"Invalid log level specified in config: {level_str}")
        else:
            logger.info("No log level specified in config, defaulting to INFO")
        log_level = logging.INFO

    # Create colored formatter
    formatter = ColoredFormatter(
        fmt="[%(asctime)s %(name)s %(levelname)s] %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )

    # Configure root logger
    root_logger = logging.getLogger()
    root_logger.setLevel(log_level)

    # Clear any existing handlers
    root_logger.handlers.clear()

    # Add console handler
    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setLevel(log_level)
    console_handler.setFormatter(formatter)
    root_logger.addHandler(console_handler)

    # Log the configuration
    level_name = logging.getLevelName(log_level)
    logging.info(f"Logging initialized with level: {level_name}")


def get_logger(name: str) -> logging.Logger:
    return logging.getLogger(name)
