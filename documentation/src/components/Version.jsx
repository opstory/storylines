import React from 'react';
import version from '../../package.json';

export default function Version() {
  return <span>{version.version}</span>;
}
