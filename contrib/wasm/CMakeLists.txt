cmake_minimum_required(VERSION 3.10)
project(gmsh_wasm CXX C)

if(NOT CMAKE_SYSTEM_NAME STREQUAL "Emscripten")
  message(FATAL_ERROR "contrib/wasm must be built with the Emscripten toolchain (emcmake cmake ...)")
endif()

include(${CMAKE_CURRENT_SOURCE_DIR}/cmake/GmshWasmOptions.cmake)

find_package(Python3 COMPONENTS Interpreter REQUIRED)

if(DEFINED MMG_LIB)
  set(MMG_LIB ${MMG_LIB} CACHE FILEPATH "" FORCE)
endif()
if(DEFINED MMG_INC)
  set(MMG_INC ${MMG_INC} CACHE PATH "" FORCE)
endif()

set(GMSH_ROOT ${CMAKE_CURRENT_SOURCE_DIR}/../..)
add_subdirectory(${GMSH_ROOT} ${CMAKE_BINARY_DIR}/gmsh)

# Generate mesh option metadata for the demo UI
set(MESH_OPTIONS_JSON ${CMAKE_CURRENT_SOURCE_DIR}/demo/mesh_options.json)
add_custom_command(
  OUTPUT ${MESH_OPTIONS_JSON}
  COMMAND ${CMAKE_COMMAND} -E make_directory ${CMAKE_CURRENT_SOURCE_DIR}/demo
  COMMAND ${Python3_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/scripts/generate_mesh_options.py
          ${GMSH_ROOT}/src/common/DefaultOptions.h ${MESH_OPTIONS_JSON}
  DEPENDS ${GMSH_ROOT}/src/common/DefaultOptions.h
          ${CMAKE_CURRENT_SOURCE_DIR}/scripts/generate_mesh_options.py
  COMMENT "Generating mesh_options.json for WASM demo"
)
add_custom_target(mesh_options ALL DEPENDS ${MESH_OPTIONS_JSON})

add_executable(gmsh_wasm bindings.cpp)
target_link_libraries(gmsh_wasm PRIVATE lib ${GMSH_EXTERNAL_LIBRARIES})
target_include_directories(gmsh_wasm PRIVATE
  ${GMSH_ROOT}/api
  ${CMAKE_BINARY_DIR}/gmsh/src/common
)

target_compile_options(gmsh_wasm PRIVATE -sNO_DISABLE_EXCEPTION_CATCHING)

if(ENABLE_WASM_OCC)
  set(_GMSH_WASM_INITIAL_MEMORY 1073741824)
else()
  set(_GMSH_WASM_INITIAL_MEMORY 536870912)
endif()

target_link_options(gmsh_wasm PRIVATE
  -lembind
  -sMODULARIZE=1
  -sEXPORT_NAME=createGmshModule
  -sEXPORT_ES6=1
  -sENVIRONMENT=web,node
  -sINITIAL_MEMORY=${_GMSH_WASM_INITIAL_MEMORY}
  -sALLOW_MEMORY_GROWTH=1
  -sSTACK_SIZE=33554432
  -sFORCE_FILESYSTEM=1
  -sNO_DISABLE_EXCEPTION_CATCHING
)

set_target_properties(gmsh_wasm PROPERTIES
  RUNTIME_OUTPUT_DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR}/pkg
)

add_dependencies(gmsh_wasm mesh_options)
