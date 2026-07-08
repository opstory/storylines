import configparser
import os
import logging


logger = logging.getLogger(__name__)


class Config:
    def __init__(self, config_file: str = "config.ini"):
        self.config_file = config_file
        self.config = configparser.ConfigParser()

        # Raise error if config file is missing, only when not in production
        if os.path.exists(config_file):
            # Read the configuration file
            self.config.read(config_file)

        # Load environment variables to override config values
        self._load_env_variables()

    def _load_env_variables(self):
        """
        Check for environment variables that match the pattern SECTION__KEY
        and override config values if they exist.
        For example: MONGODB_URL will override [mongodb] URL in config file
        """
        for env_name, env_value in os.environ.items():
            # Check if the environment variable follows our naming convention
            if "_" in env_name:
                section, key = env_name.lower().split("_", 1)

                if section not in self.config:
                    self.config.add_section(section)

                # Override the value
                self.config[section][key] = env_value
                logger.info(f"Overridden config [{section}] {key} from env var with value: {env_value}")

    _UNSET = object()

    def get(self, section: str, key: str, default=_UNSET) -> str:
        """Get a configuration value"""
        if not self.config.has_section(section) or not self.config.has_option(section, key):
            if default is self._UNSET:
                raise KeyError(f"Configuration key '{key}' not found in section '{section}'")
            logger.debug(f"Config key '{key}' not found in section '{section}', returning default: {default}")
            return default
        return self.config.get(section, key)


config = None


def setup_config(config_file: str):
    global config
    config = Config(config_file)


def get_config() -> Config:
    if config is None:
        raise ValueError("Configuration has not been set up. Call setup_config first.")
    return config
