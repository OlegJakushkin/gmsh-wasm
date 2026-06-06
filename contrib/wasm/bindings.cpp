#include <emscripten/bind.h>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

#include "GmshConfig.h"

extern "C" {
#include "gmshc.h"
}

namespace {

std::string g_lastError;

void setError(int ierr, const char *context)
{
  if(ierr) {
    g_lastError = std::string(context) + " (error " + std::to_string(ierr) + ")";
  }
}

void clearError() { g_lastError.clear(); }

std::vector<size_t> copySizeArray(size_t *data, size_t n)
{
  if(!data || !n) return {};
  std::vector<size_t> out(data, data + n);
  gmshFree(data);
  return out;
}

std::vector<double> copyDoubleArray(double *data, size_t n)
{
  if(!data || !n) return {};
  std::vector<double> out(data, data + n);
  gmshFree(data);
  return out;
}

std::vector<int> copyIntArray(int *data, size_t n)
{
  if(!data || !n) return {};
  std::vector<int> out(data, data + n);
  gmshFree(data);
  return out;
}

} // namespace

struct MeshData {
  std::vector<size_t> nodeTags;
  std::vector<double> coords;
  std::vector<int> elementTypes;
  std::vector<std::vector<size_t>> elementTags;
  std::vector<std::vector<size_t>> elementNodeTags;
};

void gmshWasmInitialize()
{
  clearError();
  int argc = 0;
  char **argv = nullptr;
  int ierr = 0;
  gmshInitialize(argc, argv, 0, 0, &ierr);
  setError(ierr, "gmshInitialize");
}

void gmshWasmFinalize()
{
  int ierr = 0;
  gmshFinalize(&ierr);
  setError(ierr, "gmshFinalize");
}

bool gmshWasmIsInitialized()
{
  int ierr = 0;
  return gmshIsInitialized(&ierr) != 0;
}

void gmshWasmRestoreMeshDefaults()
{
  int ierr = 0;
  gmshOptionRestoreDefaults(&ierr);
  setError(ierr, "gmshOptionRestoreDefaults");
}

void gmshWasmSetOptionNumber(const std::string &name, double value)
{
  int ierr = 0;
  gmshOptionSetNumber(name.c_str(), value, &ierr);
  setError(ierr, "gmshOptionSetNumber");
}

double gmshWasmGetOptionNumber(const std::string &name)
{
  int ierr = 0;
  double value = 0.;
  gmshOptionGetNumber(name.c_str(), &value, &ierr);
  setError(ierr, "gmshOptionGetNumber");
  return value;
}

void gmshWasmSetOptionString(const std::string &name, const std::string &value)
{
  int ierr = 0;
  gmshOptionSetString(name.c_str(), value.c_str(), &ierr);
  setError(ierr, "gmshOptionSetString");
}

void gmshWasmSetOptionColor(const std::string &name, int r, int g, int b, int a)
{
  int ierr = 0;
  gmshOptionSetColor(name.c_str(), r, g, b, a, &ierr);
  setError(ierr, "gmshOptionSetColor");
}

void gmshWasmLoadGeo(const std::string &geo)
{
  clearError();
  int ierr = 0;
  gmshClear(&ierr);
  setError(ierr, "gmshClear");
  if(ierr) return;

  std::string normalized;
  normalized.reserve(geo.size());
  for(char ch : geo) {
    if(ch == '\r') continue;
    if(ch == '\t') {
      if(!normalized.empty() && normalized.back() != ' ' && normalized.back() != '\n')
        normalized.push_back(' ');
      continue;
    }
    if(ch == '\n') {
      while(!normalized.empty() && (normalized.back() == ' ' || normalized.back() == '\n'))
        normalized.pop_back();
      normalized.push_back('\n');
      continue;
    }
    normalized.push_back(ch);
  }
  while(!normalized.empty() && (normalized.back() == ' ' || normalized.back() == '\n'))
    normalized.pop_back();
  if(!normalized.empty()) normalized.push_back('\n');

  const std::string path = "/model.geo";
  {
    std::ofstream out(path.c_str());
    if(!out) {
      g_lastError = "Failed to write geometry to virtual filesystem";
      return;
    }
    out << normalized;
  }

  gmshOpen(path.c_str(), &ierr);
  setError(ierr, "gmshOpen");
}

void gmshWasmGenerateMesh(int dim)
{
  clearError();
  int ierr = 0;
  try {
    gmshModelMeshGenerate(dim, &ierr);
  }
  catch(const std::exception &e) {
    g_lastError = std::string("generateMesh: ") + e.what();
    ierr = 1;
  }
  catch(...) {
    g_lastError = "generateMesh: unknown C++ exception";
    ierr = 1;
  }
  if(ierr) {
    int logErr = 0;
    char *logMsg = nullptr;
    gmshLoggerGetLastError(&logMsg, &logErr);
    if(!logErr && logMsg) {
      g_lastError = logMsg;
      gmshFree(logMsg);
    }
    else if(g_lastError.empty()) {
      setError(ierr, "gmshModelMeshGenerate");
    }
  }
}

MeshData gmshWasmGetMesh()
{
  MeshData mesh;
  clearError();
  int ierr = 0;

  size_t *nodeTags = nullptr;
  size_t nodeTags_n = 0;
  double *coord = nullptr;
  size_t coord_n = 0;
  double *parametricCoord = nullptr;
  size_t parametricCoord_n = 0;

  gmshModelMeshGetNodes(&nodeTags, &nodeTags_n, &coord, &coord_n,
                        &parametricCoord, &parametricCoord_n,
                        -1, -1, 0, 0, &ierr);
  if(parametricCoord) gmshFree(parametricCoord);
  if(ierr) {
    setError(ierr, "gmshModelMeshGetNodes");
    return mesh;
  }

  mesh.nodeTags = copySizeArray(nodeTags, nodeTags_n);
  mesh.coords = copyDoubleArray(coord, coord_n);

  int *types = nullptr;
  size_t types_n = 0;
  size_t **elementTagsArr = nullptr;
  size_t *nelementTags = nullptr;
  size_t nnelementTags = 0;
  size_t **vertexTagsArr = nullptr;
  size_t *nvertexTags = nullptr;
  size_t nnvertexTags = 0;

  gmshModelMeshGetElements(&types, &types_n, &elementTagsArr, &nelementTags,
                           &nnelementTags, &vertexTagsArr, &nvertexTags,
                           &nnvertexTags, -1, -1, &ierr);
  if(ierr) {
    setError(ierr, "gmshModelMeshGetElements");
    if(types) gmshFree(types);
    return mesh;
  }

  mesh.elementTypes = copyIntArray(types, types_n);

  for(size_t i = 0; i < nnelementTags; ++i) {
    mesh.elementTags.emplace_back(elementTagsArr[i],
                                  elementTagsArr[i] + nelementTags[i]);
    mesh.elementNodeTags.emplace_back(vertexTagsArr[i],
                                      vertexTagsArr[i] + nvertexTags[i]);
    gmshFree(elementTagsArr[i]);
    gmshFree(vertexTagsArr[i]);
  }

  if(elementTagsArr) gmshFree(elementTagsArr);
  if(vertexTagsArr) gmshFree(vertexTagsArr);
  if(nelementTags) gmshFree(nelementTags);
  if(nvertexTags) gmshFree(nvertexTags);

  return mesh;
}

std::string gmshWasmGetLastError() { return g_lastError; }

int gmshWasmGetEntityCount(int dim)
{
  clearError();
  int ierr = 0;
  int *dimTags = nullptr;
  size_t dimTags_n = 0;
  gmshModelGetEntities(&dimTags, &dimTags_n, dim, &ierr);
  if(ierr) {
    setError(ierr, "gmshModelGetEntities");
    if(dimTags) gmshFree(dimTags);
    return -1;
  }
  const int count = static_cast<int>(dimTags_n / 2);
  if(dimTags) gmshFree(dimTags);
  return count;
}

bool gmshWasmHasOpenCascade()
{
#if defined(HAVE_OCC)
  return true;
#else
  return false;
#endif
}

struct WasmCapabilities {
  bool builtInSolver;
  bool petsc;
  bool getdp;
  bool openCascade;
};

WasmCapabilities gmshWasmGetCapabilities()
{
  WasmCapabilities caps;
#if defined(HAVE_SOLVER)
  caps.builtInSolver = true;
#else
  caps.builtInSolver = false;
#endif
#if defined(HAVE_PETSC)
  caps.petsc = true;
#else
  caps.petsc = false;
#endif
#if defined(HAVE_GETDP)
  caps.getdp = true;
#else
  caps.getdp = false;
#endif
#if defined(HAVE_OCC)
  caps.openCascade = true;
#else
  caps.openCascade = false;
#endif
  return caps;
}

EMSCRIPTEN_BINDINGS(gmsh_wasm_module)
{
  emscripten::value_object<MeshData>("MeshData")
    .field("nodeTags", &MeshData::nodeTags)
    .field("coords", &MeshData::coords)
    .field("elementTypes", &MeshData::elementTypes)
    .field("elementTags", &MeshData::elementTags)
    .field("elementNodeTags", &MeshData::elementNodeTags);

  emscripten::register_vector<size_t>("VectorSizeT");
  emscripten::register_vector<double>("VectorDouble");
  emscripten::register_vector<int>("VectorInt");
  emscripten::register_vector<std::vector<size_t>>("VectorVectorSizeT");

  emscripten::value_object<WasmCapabilities>("WasmCapabilities")
    .field("builtInSolver", &WasmCapabilities::builtInSolver)
    .field("petsc", &WasmCapabilities::petsc)
    .field("getdp", &WasmCapabilities::getdp)
    .field("openCascade", &WasmCapabilities::openCascade);

  emscripten::function("initialize", &gmshWasmInitialize);
  emscripten::function("finalize", &gmshWasmFinalize);
  emscripten::function("isInitialized", &gmshWasmIsInitialized);
  emscripten::function("restoreMeshDefaults", &gmshWasmRestoreMeshDefaults);
  emscripten::function("setOptionNumber", &gmshWasmSetOptionNumber);
  emscripten::function("getOptionNumber", &gmshWasmGetOptionNumber);
  emscripten::function("setOptionString", &gmshWasmSetOptionString);
  emscripten::function("setOptionColor", &gmshWasmSetOptionColor);
  emscripten::function("loadGeo", &gmshWasmLoadGeo);
  emscripten::function("generateMesh", &gmshWasmGenerateMesh);
  emscripten::function("getMesh", &gmshWasmGetMesh);
  emscripten::function("getLastError", &gmshWasmGetLastError);
  emscripten::function("getEntityCount", &gmshWasmGetEntityCount);
  emscripten::function("hasOpenCascade", &gmshWasmHasOpenCascade);
  emscripten::function("getCapabilities", &gmshWasmGetCapabilities);
}
