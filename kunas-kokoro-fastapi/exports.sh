# Sourced by Umbrel. Treat the local selector as data, never shell input.
export APP_KUNAS_KOKORO_GPU=0
_kokoro_file="${EXPORTS_APP_DATA_DIR}/gpu-device"
if [[ -f "$_kokoro_file" && -r "$_kokoro_file" ]]; then
  _kokoro_choice=''
  IFS= read -r _kokoro_choice < "$_kokoro_file" || true
  if [[ "$_kokoro_choice" =~ ^(0|[1-9][0-9]*|GPU-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$ ]]; then
    export APP_KUNAS_KOKORO_GPU="$_kokoro_choice"
  fi
  unset _kokoro_choice
fi
unset _kokoro_file
